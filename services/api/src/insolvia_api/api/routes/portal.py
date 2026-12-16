"""The client portal's own routes (ADR 0023) — what a CLIENT reaches.

EVERY ROUTE HERE TAKES `Client` AND NOTHING ELSE AUTHENTICATES THEM.
tests/unit/test_portal_routes.py walks both route tables to hold that down
from both sides: every `/v1/portal/` route admits the client class only, and
no other route admits it at all.

A CLIENT REACHES CASES THROUGH THEIR CLIENT RECORD (#501): `GET
/v1/portal/cases` lists the cases their debtors name, and every case route is
under `/v1/portal/cases/{case_id}/` and takes `PortalCaseDep`, the
per-request case check (`api/client_auth.py`). A case that fails it —
another firm's, one with no debtor of theirs, one hidden for them — is a 404.

Reads go through projections that take the `ClientAccessor`, never
`CaseStore.get`: a client may read the firm's name, their cases' public
status, the questionnaire, their own candidates and their document
requests, and never the confirmed case record.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends
from insolvia_core.access import ClientAccessor
from insolvia_core.access_log import record_access
from insolvia_core.candidates import PENDING, CandidateOrigin, withdraw
from insolvia_core.errors import ConflictError
from insolvia_core.portal_access import client_display_name
from insolvia_core.ports import AccessLog, CandidateStore, FirmStore
from insolvia_core.questionnaire import ResolvedSection, resolve
from insolvia_core.questions import CHANNEL as ANSWER_CHANNEL
from insolvia_core.questions import (
    answer_json,
    answer_ref,
    create_answer,
    is_own_answer,
    own_answer_or_404,
    parse_answer,
    portal_sections_json,
    revise_answer,
)

from insolvia_api.api.client_auth import (
    Client,
    ClientPrincipal,
    PortalCase,
    PortalCaseDep,
    check_case,
    record_portal,
)
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import portal as wire

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["portal"])


def _access_log(deps: ApiDependencies) -> AccessLog:
    if deps.access_log is None:
        raise RuntimeError("access log is not composed")
    return deps.access_log


def _wire_case(case: PortalCase) -> wire.PortalCase:
    return wire.PortalCase(
        id=case.case_id,
        roles=list(case.roles),
        status=wire.CasePublicStatus(
            chapter=case.status.chapter, stage=case.status.stage
        ),
    )


@router.get("/v1/portal/me")
def portal_me(client: Client, deps: Deps) -> wire.PortalMe:
    """The portal's "is my session good, and whose portal is this?" probe:
    the firm's name and the client's name — the CLIENT RECORD's current
    name, never anything the token carries. Recorded as `portal.read` under
    the client — every portal request is on the access log (ADR 0023 §
    Audit)."""
    if deps.firm_store is None:
        raise RuntimeError("firm store is not composed")
    record = deps.firm_store.get_client(client.firm_id, client.client_id)
    _access_log(deps).record(
        record_access(
            client_id=client.client_id, principal=client.subject, action="portal.read"
        )
    )
    return wire.PortalMe(
        subject=client.subject,
        display_name=client_display_name(record) if record else "",
        firm=wire.PortalFirm(name=client.firm.name),
    )


@router.get("/v1/portal/cases")
def portal_cases(client: Client, deps: Deps) -> wire.PortalCases:
    """The cases this client reaches, each with its public status — every
    case a debtor of theirs is on, through the same check every case route
    passes. A hidden case is simply absent. Each listed case is a
    `portal.read` row."""
    if deps.debtor_store is None:
        raise RuntimeError("debtor store is not composed")
    case_ids = sorted(
        {case_id for case_id, _ in deps.debtor_store.roles_for_client(client.client_id)}
    )
    reachable = [
        checked
        for checked in (check_case(deps, client, case_id) for case_id in case_ids)
        if checked is not None
    ]
    for checked in reachable:
        record_portal(deps, client, checked, "portal.read")
    return wire.PortalCases(cases=[_wire_case(case) for case in reachable])


@router.get("/v1/portal/cases/{case_id}", responses=responses(404))
def portal_case(client: Client, case: PortalCaseDep, deps: Deps) -> wire.PortalCase:
    """One case the client reaches — 404 for any other."""
    record_portal(deps, client, case, "portal.read")
    return _wire_case(case)


@router.get("/v1/portal/cases/{case_id}/questionnaire", responses=responses(404))
def portal_questionnaire(
    client: Client, case: PortalCaseDep, deps: Deps
) -> wire.PortalQuestionnaire:
    """The questionnaire's sections as this client's firm configured them —
    the enabled ones only, each with the instructions in force (ADR 0023
    PR 3). A section the firm switched off is simply absent: the answer
    says nothing about what is hidden, not even that something is.

    Read from the client's FIRM, never from anything in the request — the
    firm id on the ClientAccessor came from the access row. Recorded as
    `portal.read` against the case.
    """
    if deps.firm_store is None:
        raise RuntimeError("firm store is not composed")
    config = deps.firm_store.get_questionnaire(client.firm_id)
    record_portal(deps, client, case, "portal.read")
    # Since ADR 0023 PR 4 each section carries its questions.
    return wire.PortalQuestionnaire.model_validate(portal_sections_json(config))


# ── Answers (ADR 0023 PR 4 / #363) ──────────────────────────────────
#
# An answer is a CANDIDATE — `create_candidate` with the client origin from
# the verified token — in the case's one review queue. Nothing here writes,
# or reads, a case record: the only way an answer reaches case data is a
# person accepting it through `/v1/cases/<id>/extraction/candidates/…/review`.

# An answer is a handful of short fields; a bigger body is a mistake.
MAX_ANSWER_BODY = Depends(max_body(16 * 1024))


def _answer_stores(
    deps: ApiDependencies,
) -> tuple[CandidateStore, AccessLog, FirmStore]:
    if deps.candidate_store is None or deps.access_log is None:
        raise RuntimeError("the candidate store and access log are not composed")
    if deps.firm_store is None:
        raise RuntimeError("firm store is not composed")
    return deps.candidate_store, deps.access_log, deps.firm_store


def _sections(
    firm_store: FirmStore, client: ClientAccessor
) -> tuple[ResolvedSection, ...]:
    """The firm's questionnaire as it stands NOW — read on every answer
    request, so a section switched off stops taking answers immediately."""
    return resolve(firm_store.get_questionnaire(client.firm_id))


def _log_answer(case: PortalCase, candidate_id: str, what: str) -> None:
    # GLBA: ids and the verb — never the value, never the question's text.
    logger.info(
        "portal answer",
        extra={"case_id": case.case_id, "candidate_id": candidate_id, "what": what},
    )


@router.get("/v1/portal/cases/{case_id}/answers", responses=responses(404))
def list_answers(client: Client, case: PortalCaseDep, deps: Deps) -> wire.Answers:
    """This client's own answers, every status — the questionnaire's resume
    state (ADR 0023: reviewed rows are immutable and a change is a new
    candidate, so there is no second draft store). Only `origin.subject ==
    self`, and only in sections the firm still shows: nobody else's
    candidates, and nothing about them, not even a count."""
    candidate_store, _, firm_store = _answer_stores(deps)
    sections = _sections(firm_store, client)
    enabled = {resolved.section.id for resolved in sections if resolved.enabled}
    answers: list[wire.Answer] = []
    for candidate in candidate_store.list_for_case(case.case_id):
        if not is_own_answer(candidate, subject=client.subject):
            continue
        ref = answer_ref(candidate)
        if ref is None or ref.question.section not in enabled:
            continue
        answers.append(wire.Answer.model_validate(answer_json(candidate, ref)))
    record_portal(deps, client, case, "portal.read")
    return wire.Answers(answers=answers)


@router.post(
    "/v1/portal/cases/{case_id}/answers",
    status_code=201,
    dependencies=[MAX_ANSWER_BODY],
    responses=responses(404, 409),
)
def create_answer_route(
    body: wire.AnswerSubmission,
    client: Client,
    case: PortalCaseDep,
    principal: ClientPrincipal,
    deps: Deps,
) -> wire.Answer:
    """Answer one question: `{questionId, filingRole?, value}` → 201 with
    the pending answer. The origin is the verified token's — channel
    `client`, the portal app client, the subject — never anything the body
    says. 409 when a one-answer question already has a pending answer
    from this client (change that one), or the pending bound is reached."""
    candidate_store, _, firm_store = _answer_stores(deps)
    parsed = parse_answer(
        body.model_dump(by_alias=True, exclude_unset=True),
        sections=_sections(firm_store, client),
        roles=case.roles,
    )
    candidate = create_answer(
        parsed,
        case_id=case.case_id,
        origin=CandidateOrigin(
            channel=ANSWER_CHANNEL,
            app_client_id=principal.client_id,
            subject=client.subject,
        ),
        existing=candidate_store.list_for_case(case.case_id),
    )
    candidate_store.create(candidate)
    record_portal(deps, client, case, "portal.answer")
    _log_answer(case, candidate.id, "created")
    ref = answer_ref(candidate)
    if ref is None:  # pragma: no cover - create_answer writes the locator
        raise RuntimeError("an answer was written without its question")
    return wire.Answer.model_validate(answer_json(candidate, ref))


@router.put(
    "/v1/portal/cases/{case_id}/answers/{answer_id}",
    dependencies=[MAX_ANSWER_BODY],
    responses=responses(404, 409),
)
def update_answer(
    answer_id: str,
    body: wire.AnswerRevision,
    client: Client,
    case: PortalCaseDep,
    deps: Deps,
) -> wire.Answer:
    """Change a PENDING answer's value: `{value}`. Edit-while-pending (ADR
    0023 § Writes) — once staff have acted on it, 409, and a change is a
    new answer. Someone else's candidate, or one in a section the firm has
    since switched off, is a 404. The CAS on `pending` means an edit that
    races a reviewer loses rather than rewriting what they just accepted."""
    candidate_store, _, firm_store = _answer_stores(deps)
    candidate, ref = own_answer_or_404(
        candidate_store.get(case.case_id, answer_id),
        subject=client.subject,
        sections=_sections(firm_store, client),
    )
    revised = revise_answer(candidate, ref, body.value)
    if candidate_store.update(revised, expected_status=PENDING) is None:
        raise ConflictError("this answer has already been reviewed")
    record_portal(deps, client, case, "portal.answer")
    _log_answer(case, revised.id, "updated")
    return wire.Answer.model_validate(answer_json(revised, ref))


@router.delete(
    "/v1/portal/cases/{case_id}/answers/{answer_id}", responses=responses(404, 409)
)
def withdraw_answer(
    answer_id: str, client: Client, case: PortalCaseDep, deps: Deps
) -> wire.Answer:
    """Withdraw a PENDING answer — the proposer's retraction
    (`candidates.withdraw`), retained like every other terminal state.
    409 once reviewed; 404 for anything not this client's own."""
    candidate_store, _, firm_store = _answer_stores(deps)
    candidate, ref = own_answer_or_404(
        candidate_store.get(case.case_id, answer_id),
        subject=client.subject,
        sections=_sections(firm_store, client),
    )
    withdrawn = withdraw(candidate, subject=client.subject)
    if candidate_store.update(withdrawn, expected_status=PENDING) is None:
        raise ConflictError("this answer has already been reviewed")
    record_portal(deps, client, case, "portal.answer")
    _log_answer(case, withdrawn.id, "withdrawn")
    return wire.Answer.model_validate(answer_json(withdrawn, ref))
