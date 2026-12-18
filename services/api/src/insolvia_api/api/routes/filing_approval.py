"""The attorney's per-filing approval (ADR 0024, guardrail 1) under
`/v1/cases/<id>/filing-approval` — core/filing_approval.py is the rule.

    GET     what would be approved (the filing set, its checklist, the fee
            handling, the digest over all of it) and the case's current
            approval — VOIDED, recorded, if the filing set has changed since
    POST    approve: `{digest, credential_id?}`, the digest the client
            rendered. 201 with the same view; the one producer of a filing
            job
    DELETE  cancel a pending approval before the filing worker uses it

and, under `/v1/cases/<id>/filings/<filing_id>/resolution` (ADR 0024 PR 8):

    POST    the attorney's answer to a hand-back or an unknown outcome —
            `{outcome: "filed" | "not_filed", docket_checked: true,
            case_number?, filed_at?, confirmation_document_id?}`;
            core/filing_outcome.py is the rule. 200 with the same view.

The view carries `filing` — the current approval's filing record, as the
worker left it (`insolvia_core.filings.filing_json`) — once the worker has
claimed it: its state, the court's confirmation, the hand-back note, the
receipt document and the resolution.

THE GATES, in the order they run: the staff token; `cases` view (the case is
resolved under the caller's accessor, an undistinguishing 404 otherwise, the
read recorded); `electronic_filing` — hidden for every role until an admin
grants it, so a paralegal is refused here before anything else (403); then,
for POST, everything `approve_filing` refuses — a sign-in older than
APPROVAL_SIGN_IN_MAX_AGE_SECONDS (403 ReauthenticationRequired, checked here
AND in the domain function), not an attorney (403), a filing set with a
blocker (409 FilingSetNotReady, with the blocker ids), a digest other than
today's (409), no current authorization or no openable court login of the
caller's own for this court (403), a filing already in flight (409). No
attorney id appears in any URL or body: the approver is the token's
subject, and the credential is looked up in the approver's own partition —
"only the credential's owner may approve" by construction.

WHAT IS SHOWN IS WHAT IS APPROVED. The client renders `basis` and posts its
`digest` back; the route recomputes the basis from the stores and refuses a
mismatch, so an approval can never be recorded for something the attorney
was not looking at (the authorization text's own pattern).

Responses are `Cache-Control: no-store` — an approval is an instruction to
file, and nothing between here and the browser should keep one.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated, Any, Final

from fastapi import APIRouter, Depends, Response
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.auth import ReauthenticationRequiredError
from insolvia_core.cases import Case
from insolvia_core.errors import NotFoundError
from insolvia_core.filings import filing_json
from insolvia_core.firms import ADD_EDIT, CASES, ELECTRONIC_FILING, VIEW_ONLY
from insolvia_core.ports import (
    AccessLog,
    CaseEntityStore,
    CaseStore,
    DebtorStore,
    FilingStore,
)

from insolvia_api.api.auth import StaffPrincipal, fresh_sign_in, permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import ErrorBody, body_json, responses
from insolvia_api.api.routing import WireJSONResponse, WireRoute, max_body
from insolvia_api.api.schemas import filing_approval as wire
from insolvia_api.core.filing_approval import (
    APPROVAL_SIGN_IN_MAX_AGE_SECONDS,
    ApprovalBasis,
    FilingApproval,
    FilingQueueUnavailableError,
    FilingSetNotReadyError,
    approval_json,
    approve_filing,
    basis_for_case,
    basis_json,
    cancel_approval,
    current_approval,
)
from insolvia_api.core.filing_outcome import (
    ResolutionRefusedError,
    parse_resolution,
    resolve_filing,
)
from insolvia_api.core.packet_assembly import CaseData
from insolvia_api.core.ports import FilingApprovalStore, PacketStore

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["filing-approval"])

# The resolution route's clock — a seam so the unit tier can stand at a
# far-future date the fixtures name (the lease, the petition-date window).
resolution_clock: Callable[[], float] = time.time

# A digest and maybe a credential id. The cap refuses anything else first.
MAX_REQUEST_BYTES: Final = 1024

CaseViewer = Annotated[Accessor, Depends(permitted(CASES, VIEW_ONLY))]
CaseEditor = Annotated[Accessor, Depends(permitted(CASES, ADD_EDIT))]
FilingViewer = Annotated[Accessor, Depends(permitted(ELECTRONIC_FILING, VIEW_ONLY))]
FilingEditor = Annotated[Accessor, Depends(permitted(ELECTRONIC_FILING, ADD_EDIT))]
# A parameter, so it runs after the permission checks, as it did.
BodyCap = Annotated[None, Depends(max_body(MAX_REQUEST_BYTES))]

_QUEUE_UNAVAILABLE: dict[int | str, dict[str, Any]] = {
    503: {"model": ErrorBody, "description": "filing is unavailable"}
}


def _not_ready(error: FilingSetNotReadyError) -> WireJSONResponse:
    body = wire.FilingSetNotReady(
        error="FilingSetNotReady", message=str(error), blockers=list(error.blockers)
    )
    return WireJSONResponse(body.model_dump(by_alias=True), status_code=409)


def _queue_unavailable(message: str, **headers: str) -> WireJSONResponse:
    body = ErrorBody(error="FilingQueueUnavailable", message=message)
    return WireJSONResponse(body_json(body), status_code=503, headers=headers)


@dataclass(frozen=True)
class _Stores:
    case_store: CaseStore
    debtor_store: DebtorStore
    entity_store: CaseEntityStore
    packet_store: PacketStore
    approvals: FilingApprovalStore
    filings: FilingStore
    access_log: AccessLog


def _stores(deps: ApiDependencies) -> _Stores:
    if (
        deps.case_store is None
        or deps.debtor_store is None
        or deps.case_entity_store is None
        or deps.packet_store is None
        or deps.access_log is None
        or deps.filing_approval_store is None
        or deps.filing_store is None
    ):
        raise RuntimeError(
            "case, debtor, entity, packet, approval and filing stores and the"
            " access log are not composed"
        )
    return _Stores(
        case_store=deps.case_store,
        debtor_store=deps.debtor_store,
        entity_store=deps.case_entity_store,
        packet_store=deps.packet_store,
        approvals=deps.filing_approval_store,
        filings=deps.filing_store,
        access_log=deps.access_log,
    )


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


def _case(deps: _Stores, case_id: str, accessor: Accessor) -> Case:
    case = deps.case_store.get(case_id, accessor=accessor)
    deps.access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action="case.read",
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        raise NotFoundError("case not found")
    return case


def _basis(deps: _Stores, case: Case) -> tuple[CaseData, ApprovalBasis]:
    return basis_for_case(
        case,
        debtor_store=deps.debtor_store,
        entity_store=deps.entity_store,
        packet_store=deps.packet_store,
        as_of=datetime.now(UTC).date(),
    )


def _view(
    deps: _Stores,
    basis: ApprovalBasis,
    approval: FilingApproval | None,
    *,
    now: float,
) -> wire.FilingApprovalView:
    view = wire.FilingApprovalView(
        basis=wire.ApprovalBasis.model_validate(basis_json(basis))
    )
    if approval is None:
        return view
    filing = deps.filings.get(approval.case_id, approval.filing_id)
    return view.model_copy(
        update={
            "approval": wire.Approval.model_validate(approval_json(approval, now=now)),
            **(
                {"filing": wire.Filing.model_validate(filing_json(filing))}
                if filing is not None
                else {}
            ),
        }
    )


@router.get("/v1/cases/{case_id}/filing-approval", responses=responses(404))
def read_filing_approval(
    case_id: str,
    accessor: CaseViewer,
    _filing: FilingViewer,
    deps: Deps,
    response: Response,
) -> wire.FilingApprovalView:
    stores = _stores(deps)
    case = _case(stores, case_id, accessor)
    _, basis = _basis(stores, case)
    now = time.time()
    approval = current_approval(
        case.id,
        basis=basis,
        principal=accessor.subject,
        now=now,
        approvals=stores.approvals,
        access_log=stores.access_log,
    )
    _no_store(response)
    return _view(stores, basis, approval, now=now)


@router.post(
    "/v1/cases/{case_id}/filing-approval",
    status_code=201,
    # Declared here rather than by the return annotation: the 409 and the
    # 503 are answered as bodies of their own (`_not_ready`, the queue).
    response_model=wire.FilingApprovalView,
    responses={
        **responses(404),
        409: {"model": wire.FilingSetNotReady, "description": "not approvable"},
        **_QUEUE_UNAVAILABLE,
    },
)
def approve_filing_route(
    case_id: str,
    body: wire.ApprovalSubmission,
    principal: StaffPrincipal,
    accessor: CaseViewer,
    _filing: FilingEditor,
    _cap: BodyCap,
    deps: Deps,
    response: Response,
) -> wire.FilingApprovalView | WireJSONResponse:
    stores = _stores(deps)
    if deps.filing_credential_store is None or deps.filing_authorization_store is None:
        raise RuntimeError("the filing-credential vault is not composed")
    if deps.filing_queue is None:
        # The image ahead of the infra (dependencies.py): refuse before
        # anything is recorded.
        return _queue_unavailable(
            "Filing is not configured in this environment.",
            **{"Cache-Control": "no-store"},
        )
    case = _case(stores, case_id, accessor)
    data, basis = _basis(stores, case)
    now = time.time()
    try:
        # The route's own check, before the domain function repeats it.
        fresh_sign_in(principal, APPROVAL_SIGN_IN_MAX_AGE_SECONDS)
    except ReauthenticationRequiredError:
        stores.access_log.record(
            record_access(
                case_id=case.id,
                principal=accessor.subject,
                action="filing.approve",
                outcome="denied",
                purpose="reauthentication_required",
            )
        )
        raise
    try:
        approval = approve_filing(
            body.model_dump(exclude_unset=True),
            data=data,
            basis=basis,
            firm_id=accessor.firm_id,
            attorney_id=accessor.subject,
            role=accessor.user.role,
            authenticated_at=principal.authenticated_at,
            now=now,
            credentials=deps.filing_credential_store,
            authorizations=deps.filing_authorization_store,
            approvals=stores.approvals,
            filings=stores.filings,
            queue=deps.filing_queue,
            access_log=stores.access_log,
        )
    except FilingSetNotReadyError as error:
        return _not_ready(error)
    except FilingQueueUnavailableError as error:
        logger.error("filing queue send failed; the approval was voided")
        return _queue_unavailable(str(error))
    # Metadata only: that an approval happened, never who or which case.
    logger.info("filing approved and queued")
    _no_store(response)
    return _view(stores, basis, approval, now=now)


@router.delete("/v1/cases/{case_id}/filing-approval", responses=responses(404, 409))
def cancel_filing_approval(
    case_id: str,
    accessor: CaseViewer,
    _filing: FilingViewer,
    deps: Deps,
    response: Response,
) -> wire.FilingApprovalView:
    """Cancel the pending approval. VIEW_ONLY, withdraw's reasoning: it only
    ever takes authority away, so anyone at the firm who can see the case
    and the feature may stop a filing — and no fresh sign-in is asked."""
    stores = _stores(deps)
    case = _case(stores, case_id, accessor)
    _, basis = _basis(stores, case)
    now = time.time()
    voided = cancel_approval(
        case.id,
        principal=accessor.subject,
        now=now,
        approvals=stores.approvals,
        access_log=stores.access_log,
    )
    logger.info("filing approval cancelled")
    _no_store(response)
    return _view(stores, basis, voided, now=now)


@router.post(
    "/v1/cases/{case_id}/filings/{filing_id}/resolution",
    response_model=wire.FilingApprovalView,
    responses={
        **responses(404),
        409: {"model": wire.ResolutionRefused, "description": "not resolvable"},
    },
)
def resolve_filing_route(
    case_id: str,
    filing_id: str,
    body: wire.ResolutionSubmission,
    accessor: CaseEditor,
    _filing: FilingEditor,
    _cap: BodyCap,
    deps: Deps,
    response: Response,
) -> wire.FilingApprovalView | WireJSONResponse:
    """Record what the court's docket shows for a handed-back or
    unknown-outcome filing (ADR 0024 PR 8). `cases` add/edit, because a
    `filed` outcome moves the case through its lifecycle as a PATCH would;
    the attorney check (only the filing's own) is the domain function's.
    No fresh sign-in: nothing here reaches a court (core/filing_outcome.py
    says why that is safe)."""
    stores = _stores(deps)
    documents = deps.document_store
    if documents is None:
        raise RuntimeError("the document store is not composed")
    case = _case(stores, case_id, accessor)
    filing = stores.filings.get(case.id, filing_id)
    if filing is None:
        raise NotFoundError("filing not found")
    resolution = parse_resolution(body.model_dump(exclude_unset=True))
    now = resolution_clock()
    try:
        resolve_filing(
            resolution,
            filing=filing,
            case=case,
            history=stores.case_store.lifecycle(case.id),
            principal=accessor.subject,
            now=now,
            filings=stores.filings,
            documents=documents,
            access_log=stores.access_log,
        )
    except ResolutionRefusedError as error:
        refused = wire.ResolutionRefused(
            error="ResolutionRefused", message=str(error), reason=error.reason
        )
        return WireJSONResponse(refused.model_dump(by_alias=True), status_code=409)
    # Metadata only: that a resolution happened and which way, never who.
    logger.info("filing resolved: %s", resolution.outcome)
    fresh = stores.case_store.get(case.id, accessor=accessor) or case
    _, basis = _basis(stores, fresh)
    approval = current_approval(
        fresh.id,
        basis=basis,
        principal=accessor.subject,
        now=now,
        approvals=stores.approvals,
        access_log=stores.access_log,
    )
    _no_store(response)
    return _view(stores, basis, approval, now=now)
