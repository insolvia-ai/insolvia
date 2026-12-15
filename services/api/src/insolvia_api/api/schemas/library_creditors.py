"""`/v1/firm/creditors` — the firm's reusable creditor library. Snake_case on
the wire, as `insolvia_core.library_creditors` stores and sends it."""

from __future__ import annotations

from pydantic import StrictBool

from insolvia_api.api.schemas.base import SnakeWireModel
from insolvia_api.api.schemas.firm import Address


class LibraryNoticeParty(SnakeWireModel):
    """Someone else to notify about the debt. Pruned, but always carries its
    id and an address (`{}` when none is known)."""

    id: str
    name: str | None = None
    account_last4: str | None = None
    address: Address


class LibraryCreditor(SnakeWireModel):
    id: str
    name: str
    # `{}` when none is known.
    address: Address
    additional_notice_parties: list[LibraryNoticeParty]
    preferred: bool
    created_at: str
    updated_at: str
    # Left out — not null — when there are none.
    notes: str | None = None


class LibraryCreditors(SnakeWireModel):
    creditors: list[LibraryCreditor]


class NoticePartyInput(SnakeWireModel):
    # Kept on an edit, so provenance keeps pointing at the same party.
    id: str | None = None
    name: str | None = None
    address: Address | None = None
    account_last4: str | None = None


class LibraryCreditorSave(SnakeWireModel):
    """The whole record, for POST and PUT alike.
    `insolvia_core.library_creditors.parse_library_creditor` owns the rules."""

    name: str | None = None
    address: Address | None = None
    additional_notice_parties: list[NoticePartyInput] | None = None
    preferred: StrictBool | None = None
    notes: str | None = None
