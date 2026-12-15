"""The forms hub (issue 13.2 / #343): `GET /v1/cases/<id>/forms` lists every
form the case's chapter and pin require, with per-form status; `GET
/v1/cases/<id>/forms/<form>/preview` renders exactly one of them.

**Preview runs IN THIS REQUEST, not as a pipeline job.** ADR 0015 keeps
minutes-long work off the lambdalith and behind `api/routes/jobs.py`'s
accept/poll pair — packet assembly renders thirteen PDFs and is exactly that.
This route renders ONE, and `core/form_fill.py`'s own module docstring says
why that stays synchronous: "packet assembly (9.6) calls it once per form
from a worker; a single-form render stays fast enough for a synchronous
caller too." A single `fill_form` call is a few hundred milliseconds of pure
PDF manipulation, nowhere near the API Gateway's 30-second ceiling, so
wrapping it in a job would trade a sub-second response for a poll loop with
no reason for one.

**Same access and permission path as packets** (`api/routes/packets.py`):
`VIEW_ONLY` on `CASES`, because rendering a form is a projection of records
the caller can already read — it writes nothing to the case. The rendered
bytes ARE written, to the same bucket packets use, under their own prefix
(`core/forms_hub.form_preview_object_key`) — that write is this service's
own, the same shape `packet_assembly`'s worker write is, just from the API
role instead of the worker's (the bucket module already grants the API role
`s3:PutObject` across the whole bucket for exactly this reason: presigning an
upload needs it).

**200 either way, the creditor-matrix route's contract**: the outcome is
either a short-lived download URL (`problems` empty) or every reason the form
could not render (`problems` non-empty, no URL) — never both, and never a
partial form. A 4xx would turn the problem list into an error body, and the
list is precisely what the client renders next to each blocked row.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.documents import expiry_timestamp
from insolvia_core.errors import NotFoundError
from insolvia_core.firms import CASES, VIEW_ONLY
from insolvia_core.ports import (
    AccessLog,
    CaseEntityStore,
    CaseStore,
    DebtorStore,
    DocumentBlobStore,
    TaskStore,
    TaxIdCipher,
    TaxIdStore,
)

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute
from insolvia_api.api.schemas import forms_hub as wire
from insolvia_api.core.form_overlay import (
    output_options_json,
    parse_output_options_query,
)
from insolvia_api.core.forms_hub import (
    FormSummary,
    form_metric_json,
    form_preview_object_key,
    forms_hub,
    new_preview_id,
    render_form_preview,
)
from insolvia_api.core.packet_assembly import (
    PacketProblem,
    disclose_tax_ids,
    packet_form_series,
    problem_json,
    read_case_data,
)

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["forms"])

CaseViewer = Annotated[Accessor, Depends(permitted(CASES, VIEW_ONLY))]

# The document/packet download route's TTL: the app asks for a URL at the
# moment the preparer clicks "preview" and opens it immediately.
DOWNLOAD_URL_TTL_SECONDS = 5 * 60

# The PDF content type every rendered preview carries.
PREVIEW_CONTENT_TYPE = "application/pdf"


@dataclass(frozen=True)
class _Stores:
    case_store: CaseStore
    debtor_store: DebtorStore
    entity_store: CaseEntityStore
    blobs: DocumentBlobStore
    task_store: TaskStore
    access_log: AccessLog
    tax_id_store: TaxIdStore
    tax_id_cipher: TaxIdCipher


def _stores(deps: ApiDependencies) -> _Stores:
    if (
        deps.case_store is None
        or deps.debtor_store is None
        or deps.case_entity_store is None
        or deps.document_blobs is None
        or deps.task_store is None
        or deps.access_log is None
        or deps.tax_id_store is None
        or deps.tax_id_cipher is None
    ):
        raise RuntimeError(
            "case store, debtor store, entity store, blob store, task store,"
            " access log, tax-id store and tax-id cipher are not composed"
        )
    return _Stores(
        case_store=deps.case_store,
        debtor_store=deps.debtor_store,
        entity_store=deps.case_entity_store,
        blobs=deps.document_blobs,
        task_store=deps.task_store,
        access_log=deps.access_log,
        tax_id_store=deps.tax_id_store,
        tax_id_cipher=deps.tax_id_cipher,
    )


def _open_task_counts(task_store: TaskStore, case_id: str) -> dict[str, int]:
    """Open (not-done) tasks anchored to each form series, by the SAME short
    form key `FormSummary.form` carries (issue #356 / 14.4's `formSeries`
    field is deliberately spelled to match it — see core/tasks.py). A task
    anchored to a series this case does not currently file, or to a key
    nobody defined, simply never matches a row here — the same "storage
    validates shape, not the set of real forms" rule `core/tasks.py`'s module
    docstring states for that field.
    """
    counts: dict[str, int] = {}
    for task in task_store.list_for_case(case_id):
        if task.form_series is None or task.done:
            continue
        counts[task.form_series] = counts.get(task.form_series, 0) + 1
    return counts


def _problems(problems: tuple[PacketProblem, ...]) -> list[wire.PacketProblem]:
    return [wire.PacketProblem.model_validate(problem_json(p)) for p in problems]


def _form_summary(summary: FormSummary, *, open_task_count: int) -> wire.FormSummary:
    view = wire.FormSummary(
        series=summary.series,
        form=summary.form,
        title=summary.title,
        official_number=summary.official_number,
        problems=_problems(summary.problems),
        # Present even at zero — a client asking "does this row have a task
        # count" gets one answer rather than treating absence as its own
        # falsy state, the same reasoning `metric` does NOT follow only
        # because a metric genuinely has no meaning for some forms (B101, the
        # declaration) where a task count always does.
        open_task_count=open_task_count,
    )
    if summary.metric is None:
        return view
    metric = wire.FormMetric.model_validate(form_metric_json(summary.metric))
    return view.model_copy(update={"metric": metric})


@router.get("/v1/cases/{case_id}/forms", responses=responses(404))
def list_case_forms_route(
    case_id: str, accessor: CaseViewer, deps: Deps
) -> wire.CaseForms:
    """Every form this case's chapter and pin require, each with its item
    count or dollar total (where the issue defines one) and its own slice of
    the completeness gate's problem list.

    Built entirely from `packet_assembly`'s own functions — `packet_form_series`
    for which forms, `completeness_problems` for what is wrong — grouped per
    form rather than flattened, never a second definition of either.
    """
    stores = _stores(deps)

    case = stores.case_store.get(case_id, accessor=accessor)
    stores.access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action="case.read",
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        raise NotFoundError("case not found")

    data = read_case_data(
        case, debtor_store=stores.debtor_store, entity_store=stores.entity_store
    )
    summaries = forms_hub(data, as_of=datetime.now(UTC).date())
    task_counts = _open_task_counts(stores.task_store, case_id)
    return wire.CaseForms(
        forms=[
            _form_summary(s, open_task_count=task_counts.get(s.form, 0))
            for s in summaries
        ]
    )


@router.get("/v1/cases/{case_id}/forms/{form}/preview", responses=responses(404))
def form_preview_route(
    case_id: str,
    form: str,
    query: Annotated[wire.OutputOptionsQuery, Query()],
    accessor: CaseViewer,
    deps: Deps,
) -> wire.FormPreview:
    """Render exactly one form and mint a short-lived URL to the PDF — or
    return the reasons it cannot render yet. Never a partial form.

    `form` is the short form key (`b101`, `b106ab`, …, `release.form`), not
    the `form/<x>` series id — the URL segment stays free of the slash that
    id carries. A form this case does not file (an unknown key, or one
    `packet_form_series` currently skips — B106J-2 with no separate
    household, B122A-2 below the median) answers 404: from a preparer's
    seat, that form simply is not part of this case, the same reading
    `assemble` gives it when it silently drops the series from the set.
    """
    stores = _stores(deps)

    case = stores.case_store.get(case_id, accessor=accessor)
    stores.access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action="form_preview.render",
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        raise NotFoundError("case not found")

    data = read_case_data(
        case, debtor_store=stores.debtor_store, entity_store=stores.entity_store
    )
    series_id = f"form/{form}"
    if series_id not in packet_form_series(data):
        raise NotFoundError("form not found")

    if form == "b121":
        # The one preview that prints the full tax identifier: the logged
        # full-value read, against the previewing caller, purpose `b121` —
        # its own row beside the form_preview.render one above. Every other
        # form projects from the record's last four or nothing.
        data = disclose_tax_ids(
            data,
            principal=accessor.subject,
            purpose="b121",
            tax_id_store=stores.tax_id_store,
            tax_id_cipher=stores.tax_id_cipher,
            access_log=stores.access_log,
        )

    # Output options (issue 13.11): the query-string spelling of the same
    # OutputOptions packet assembly's job body carries. `allow_forms=False`
    # inside parse_output_options_query — this route already names one form.
    options = parse_output_options_query(
        query.model_dump(by_alias=True, exclude_unset=True, exclude_none=True)
    )
    options_view = wire.OutputOptions.model_validate(output_options_json(options))

    now = datetime.now(UTC)
    outcome = render_form_preview(
        data, series_id, as_of=now.date(), options=options, printed_at=now
    )

    if isinstance(outcome, tuple):
        problems: tuple[PacketProblem, ...] = outcome
        logger.info(
            # GLBA: the case, the form and whether it rendered — never a
            # problem message, which can name case facts.
            "form preview blocked",
            extra={"case_id": case.id, "series": series_id, "problems": len(problems)},
        )
        return wire.FormPreview(problems=_problems(problems), options=options_view)

    content = outcome
    storage_ref = form_preview_object_key(case.id, new_preview_id())
    stores.blobs.put_bytes(
        storage_ref, content=content, content_type=PREVIEW_CONTENT_TYPE
    )
    logger.info(
        "form preview rendered",
        extra={"case_id": case.id, "series": series_id},
    )
    return wire.FormPreview(
        url=stores.blobs.download_url(storage_ref, expires_in=DOWNLOAD_URL_TTL_SECONDS),
        method="GET",
        expires_at=expiry_timestamp(DOWNLOAD_URL_TTL_SECONDS),
        problems=[],
        options=options_view,
    )
