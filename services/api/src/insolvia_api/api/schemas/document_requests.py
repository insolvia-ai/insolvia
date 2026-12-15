"""`/v1/firm/document-checklist` and `/v1/cases/{case_id}/document-requests`
(ADR 0023 PR 5): the firm's checklist and a case's requests, staff side.
The client's side is `schemas/portal_documents.py`."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class DocumentChecklistItem(WireModel):
    title: str
    kind: str
    description: str | None


class DocumentChecklist(WireModel):
    """The checklist in force and the shipped default. `updatedAt` and
    `updatedBy` are explicit nulls while `isDefault`."""

    is_default: bool
    updated_at: str | None
    updated_by: str | None
    items: list[DocumentChecklistItem]
    default_items: list[DocumentChecklistItem]


class ChecklistEntry(WireModel):
    title: str | None = None
    kind: str | None = None
    description: str | None = None


class ChecklistUpdate(WireModel):
    """Typed, not ruled: `parse_checklist_update` owns the rules."""

    items: list[ChecklistEntry] | None = None


class DocumentRequest(WireModel):
    id: str
    case_id: str
    title: str
    kind: str
    description: str | None
    status: str
    document_ids: list[str]
    created_at: str
    updated_at: str
    received_at: str | None


class Progress(WireModel):
    total: int
    received: int
    outstanding: int
    waived: int


class DocumentRequests(WireModel):
    requests: list[DocumentRequest]
    progress: Progress


class AppliedChecklist(WireModel):
    requests: list[DocumentRequest]
    progress: Progress
    # How many requests this call added; 0 on a repeat.
    added: int


class DocumentRequestCreation(WireModel):
    """Typed, not ruled: `parse_request_creation` owns the rules."""

    title: str | None = None
    kind: str | None = None
    description: str | None = None


class DocumentRequestUpdate(WireModel):
    """`waived` or `requested`; `parse_request_update` owns the rule."""

    status: str | None = None
