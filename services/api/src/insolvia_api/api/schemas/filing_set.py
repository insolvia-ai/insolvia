"""`GET /v1/cases/{caseId}/filing-set` — the filing set and the hand-off
checklist (core/filing_set.py). Optional members absent, never null. Nothing
here can carry a tax identifier: documents are named and measured, never
read."""

from __future__ import annotations

from typing import Literal

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.core.filing_set import (
    Basis,
    CheckName,
    CheckOutcome,
    DocumentSource,
    Handling,
    ItemStatus,
)


class DocumentCheck(WireModel):
    check: CheckName
    outcome: CheckOutcome
    message: str


class FilingDocument(WireModel):
    key: str
    title: str
    file_name: str
    source: DocumentSource
    handling: Handling
    checks: list[DocumentCheck]
    note: str | None = None


class FilingChecklistItem(WireModel):
    """`link` is an app segment under `/cases/<id>/`, absent when the step
    happens outside Insolvia."""

    id: str
    status: ItemStatus
    title: str
    detail: str
    link: str | None = None


class FilingCourt(WireModel):
    code: str
    name: str
    division_name: str | None = None


class FilingSetPacket(WireModel):
    id: str
    created_at: str


class FilingSet(WireModel):
    registry_release: str
    filing_method: Literal["hand_off"]
    order_basis: Basis
    names_basis: Basis
    max_bytes: int
    max_bytes_basis: Basis
    documents: list[FilingDocument]
    checklist: list[FilingChecklistItem]
    court: FilingCourt | None = None
    packet: FilingSetPacket | None = None
