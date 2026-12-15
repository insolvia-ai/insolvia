"""Document request checklists, staff side (ADR 0023 PR 5 / #364).

Two halves, gated as their scope is:

THE FIRM'S CHECKLIST under `/v1/firm/document-checklist` — read, save,
reset — is a firm setting, gated exactly as `/v1/firm/questionnaire` is:
`firm_administration` at view_only to read and add_edit to save or reset. No
access-log row, that route's reason: the log is per case and this is not.

A CASE'S REQUESTS under `/v1/cases/<case_id>/document-requests` are part of
the case's document work, so they ride the `documents` feature — view_only
to read, add_edit to change — and every request resolves the case through
`CaseStore.get` first and logs it (`case.read` / `case.update`, as tasks
do: a request is a working record of the case, not a disclosure of a
document). Applying the firm's checklist to a case is the explicit staff act
`POST .../document-requests/from-checklist`; `insolvia_core.document_requests`
says why it is not done on case open.

What the CLIENT reads and uploads against is `routes/portal_documents.py`,
through the portal's own dependency — the two principal classes never share a
route. A request becomes `received` only through a completed upload naming
it (`routes/documents.py::satisfy_request`), never through PATCH.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.document_requests import (
    build_checklist,
    checklist_json,
    create_request,
    parse_checklist_update,
    parse_request_creation,
    parse_request_update,
    request_json,
    requests_from_checklist,
    requests_json,
    resolve_checklist,
    set_status,
)
from insolvia_core.errors import NotFoundError
from insolvia_core.firms import (
    ADD_EDIT,
    DOCUMENTS,
    FIRM_ADMINISTRATION,
    VIEW_ONLY,
)
from insolvia_core.ports import AccessLog, CaseStore, DocumentRequestStore, FirmStore

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import document_requests as wire

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["document-requests"])

# Forty entries of a 120-character title and a 1,000-character description,
# up to four bytes a character, with room for the JSON around them.
MAX_REQUEST_BYTES = 256 * 1024
BODY_CAP = [Depends(max_body(MAX_REQUEST_BYTES))]

FirmViewer = Annotated[Accessor, Depends(permitted(FIRM_ADMINISTRATION, VIEW_ONLY))]
FirmEditor = Annotated[Accessor, Depends(permitted(FIRM_ADMINISTRATION, ADD_EDIT))]
CaseViewer = Annotated[Accessor, Depends(permitted(DOCUMENTS, VIEW_ONLY))]
CaseEditor = Annotated[Accessor, Depends(permitted(DOCUMENTS, ADD_EDIT))]


def _firm_store(deps: ApiDependencies) -> FirmStore:
    store = deps.firm_store
    if store is None:
        raise RuntimeError("firm store is not composed")
    return store


def _case_stores(
    deps: ApiDependencies,
) -> tuple[CaseStore, DocumentRequestStore, AccessLog]:
    if (
        deps.case_store is None
        or deps.document_request_store is None
        or deps.access_log is None
    ):
        raise RuntimeError("the document request stores are not composed")
    return deps.case_store, deps.document_request_store, deps.access_log


def _reachable_case_or_404(
    deps: ApiDependencies, accessor: Accessor, case_id: str, action: str
) -> None:
    """Resolve the case first and record the attempt either way — the
    pattern every case-scoped route module repeats (routes/tasks.py says why
    it is repeated rather than shared)."""
    case_store, _, access_log = _case_stores(deps)
    case = case_store.get(case_id, accessor=accessor)
    access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action=action,
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        raise NotFoundError("case not found")


# ── The firm's checklist ────────────────────────────────────────────


@router.get("/v1/firm/document-checklist")
def read_checklist_route(accessor: FirmViewer, deps: Deps) -> wire.DocumentChecklist:
    """The checklist in force and the shipped default beside it. A firm that
    never saved reads the default, `isDefault: true`."""
    return wire.DocumentChecklist.model_validate(
        checklist_json(_firm_store(deps).get_document_checklist(accessor.firm_id))
    )


@router.put("/v1/firm/document-checklist", dependencies=BODY_CAP)
def save_checklist_route(
    body: wire.ChecklistUpdate, accessor: FirmEditor, deps: Deps
) -> wire.DocumentChecklist:
    """Save the whole list. Answers with what was stored."""
    items = parse_checklist_update(body.model_dump(by_alias=True, exclude_unset=True))
    checklist = build_checklist(
        items, firm_id=accessor.firm_id, updated_by=accessor.subject
    )
    _firm_store(deps).put_document_checklist(checklist)
    logger.info("document checklist saved", extra={"items": len(items)})
    return wire.DocumentChecklist.model_validate(checklist_json(checklist))


@router.delete("/v1/firm/document-checklist")
def reset_checklist_route(accessor: FirmEditor, deps: Deps) -> wire.DocumentChecklist:
    """Reset to the shipped default: delete the stored list. Idempotent."""
    if _firm_store(deps).delete_document_checklist(accessor.firm_id):
        logger.info("document checklist reset to the default")
    return wire.DocumentChecklist.model_validate(checklist_json(None))


# ── A case's requests ───────────────────────────────────────────────


@router.get("/v1/cases/{case_id}/document-requests", responses=responses(404))
def list_requests_route(
    case_id: str, accessor: CaseViewer, deps: Deps
) -> wire.DocumentRequests:
    """Every request of the case, in the order asked, with the progress the
    case overview shows — arrived against outstanding."""
    _, store, _ = _case_stores(deps)
    _reachable_case_or_404(deps, accessor, case_id, "case.read")
    return wire.DocumentRequests.model_validate(
        requests_json(store.list_for_case(case_id))
    )


@router.post(
    "/v1/cases/{case_id}/document-requests",
    status_code=201,
    dependencies=BODY_CAP,
    responses=responses(404),
)
def create_request_route(
    case_id: str, body: wire.DocumentRequestCreation, accessor: CaseEditor, deps: Deps
) -> wire.DocumentRequest:
    """Ask for one more document, outside the checklist."""
    _, store, _ = _case_stores(deps)
    item = parse_request_creation(body.model_dump(by_alias=True, exclude_unset=True))
    _reachable_case_or_404(deps, accessor, case_id, "case.update")
    made = create_request(item, case_id=case_id, created_by=accessor.subject)
    store.create(made)
    logger.info("document request created", extra={"case_id": case_id, "id": made.id})
    return wire.DocumentRequest.model_validate(request_json(made))


@router.post(
    "/v1/cases/{case_id}/document-requests/from-checklist", responses=responses(404)
)
def apply_checklist_route(
    case_id: str, accessor: CaseEditor, deps: Deps
) -> wire.AppliedChecklist:
    """Request every entry of the firm's checklist the case has not already
    requested (by title, waived included). Safe to repeat: a second call adds
    nothing, and one after the firm extended its list adds the new entries.
    Answers with the whole list, its progress, and how many were added."""
    _, store, _ = _case_stores(deps)
    _reachable_case_or_404(deps, accessor, case_id, "case.update")
    checklist = resolve_checklist(
        _firm_store(deps).get_document_checklist(accessor.firm_id)
    )
    added = requests_from_checklist(
        checklist,
        store.list_for_case(case_id),
        case_id=case_id,
        created_by=accessor.subject,
    )
    for made in added:
        store.create(made)
    logger.info(
        "document checklist applied", extra={"case_id": case_id, "added": len(added)}
    )
    return wire.AppliedChecklist.model_validate(
        {**requests_json(store.list_for_case(case_id)), "added": len(added)}
    )


@router.patch(
    "/v1/cases/{case_id}/document-requests/{request_id}",
    dependencies=BODY_CAP,
    responses=responses(404),
)
def update_request_route(
    case_id: str,
    request_id: str,
    body: wire.DocumentRequestUpdate,
    accessor: CaseEditor,
    deps: Deps,
) -> wire.DocumentRequest:
    """Waive a request, or reopen one (`{"status": "waived" | "requested"}`).
    `received` is refused: only a completed upload receives a request."""
    _, store, _ = _case_stores(deps)
    status = parse_request_update(body.model_dump(by_alias=True, exclude_unset=True))
    _reachable_case_or_404(deps, accessor, case_id, "case.update")
    stored = store.get(case_id, request_id)
    if stored is None:
        raise NotFoundError("document request not found")
    written = store.update(set_status(stored, status))
    if written is None:
        raise NotFoundError("document request not found")
    logger.info(
        "document request updated",
        extra={"case_id": case_id, "id": request_id, "status": status},
    )
    return wire.DocumentRequest.model_validate(request_json(written))


@router.delete(
    "/v1/cases/{case_id}/document-requests/{request_id}",
    status_code=204,
    # No body, so no Content-Type: not JSON's, and not a default text/html.
    response_class=Response,
    responses=responses(404),
)
def delete_request_route(
    case_id: str, request_id: str, accessor: CaseEditor, deps: Deps
) -> None:
    """Withdraw a request entirely — asked in error, rather than not needed
    (that is a waiver, which stays on the record). The documents uploaded
    against it stay on the case; they were never the request's to delete."""
    _, store, _ = _case_stores(deps)
    _reachable_case_or_404(deps, accessor, case_id, "case.update")
    if not store.delete(case_id, request_id):
        raise NotFoundError("document request not found")
    logger.info(
        "document request deleted", extra={"case_id": case_id, "id": request_id}
    )
