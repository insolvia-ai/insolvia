"""The per-filing approval (ADR 0024, guardrail 1):
`/v1/cases/{caseId}/filing-approval` and the hand-back resolution.

The basis is core/filing_approval.basis_json, the approval approval_json, the
filing insolvia_core.filings.filing_json: optional members absent, never
null. Nothing here is secret — ids, states, sizes and digests, the court's
own facts — and nothing carries the debtor's data or a tax identifier.

The two request bodies are snake_case on the wire, as core parses them.
"""

from __future__ import annotations

from typing import Literal

from insolvia_core.filings import FilingState, ResolutionOutcome
from pydantic import ConfigDict, StrictBool

from insolvia_api.api.schemas.base import SnakeWireModel, WireModel
from insolvia_api.api.schemas.filing_set import FilingChecklistItem, FilingCourt
from insolvia_api.core.filing_approval import EffectiveStatus, VoidReason
from insolvia_api.core.filing_set import DocumentSource, Handling


class DocumentFile(WireModel):
    byte_size: int
    page_count: int | None = None
    sha256: str | None = None


class ApprovalDocument(WireModel):
    position: int
    key: str
    title: str
    file_name: str
    source: DocumentSource
    handling: Handling
    file: DocumentFile | None = None
    note: str | None = None


class FeeHandling(WireModel):
    handling: str
    verified: bool
    detail: str
    deadline: str | None = None


class ApprovalPacket(WireModel):
    id: str
    created_at: str
    sha256: str
    byte_size: int


class ApprovalBasis(WireModel):
    """What the attorney is shown, and what `digest` is over."""

    scheme: str
    digest: str
    ready: bool
    blockers: list[str]
    registry_release: str
    documents: list[ApprovalDocument]
    checklist: list[FilingChecklistItem]
    fee: FeeHandling
    sign_in_max_age_seconds: int
    approval_ttl_seconds: int
    court: FilingCourt | None = None
    packet: ApprovalPacket | None = None


class Approval(WireModel):
    id: str
    filing_id: str
    status: EffectiveStatus
    digest: str
    approved_by: str
    approved_at: str
    expires_at: str
    credential_id: str
    court: str
    division: str
    packet_id: str
    consumed_at: str | None = None
    voided_at: str | None = None
    void_reason: VoidReason | None = None


class FilingStep(WireModel):
    state: FilingState
    at: str


class HandBack(WireModel):
    reason: str
    stage: str
    title: str
    action: str
    link: str
    court_said: str | None = None


class Confirmation(WireModel):
    """The court's confirmation. Its stored `pageRef` is never served."""

    case_number: str
    filed_at: str
    docket_entries: list[str]
    receipt_number: str | None = None
    fee_due: str | None = None


class Resolution(WireModel):
    outcome: ResolutionOutcome
    resolved_by: str
    resolved_at: str
    docket_checked_at: str
    case_number: str | None = None
    filed_at: str | None = None
    confirmation_document_id: str | None = None


class Filing(WireModel):
    """The worker's record of the current approval's filing."""

    filing_id: str
    approval_id: str
    attorney_id: str
    state: FilingState
    court: str
    claimed_at: str
    updated_at: str
    history: list[FilingStep]
    resolvable: bool
    driver: str | None = None
    hand_back: HandBack | None = None
    unknown_reason: str | None = None
    confirmation: Confirmation | None = None
    receipt_document_id: str | None = None
    follow_ups: list[str] | None = None
    resolution: Resolution | None = None


class FilingApprovalView(WireModel):
    """The basis, and the case's current approval and its filing once there
    is one."""

    basis: ApprovalBasis
    approval: Approval | None = None
    filing: Filing | None = None


class ApprovalSubmission(SnakeWireModel):
    """`{digest, credential_id?}` — the digest of the basis the client
    rendered."""

    digest: str | None = None
    credential_id: str | None = None


class ResolutionSubmission(SnakeWireModel):
    """What the court's docket shows. Unknown keys are kept, so core's parser
    can refuse them as it always has."""

    model_config = ConfigDict(extra="allow", frozen=True)

    outcome: str | None = None
    # Strict: core requires `true` itself, and lax pydantic would turn "yes"
    # into it.
    docket_checked: StrictBool | None = None
    case_number: str | None = None
    filed_at: str | None = None
    confirmation_document_id: str | None = None


class FilingSetNotReady(WireModel):
    """409: the filing set has a blocker; `blockers` are their ids."""

    error: Literal["FilingSetNotReady"]
    message: str
    blockers: list[str]


class ResolutionRefused(WireModel):
    """409: the filing is not in a state that can be resolved."""

    error: Literal["ResolutionRefused"]
    message: str
    reason: str
