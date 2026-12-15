"""The firm's shapes. Today: the letterhead and signature block `/v1/me`
carries; the `/v1/firm` routes' models join them when that group moves."""

from __future__ import annotations

from insolvia_api.api.schemas.base import SnakeWireModel


class Address(SnakeWireModel):
    """Snake_case and pruned (absent members left out), exactly as
    `insolvia_core.firms` stores and sends it."""

    line1: str | None = None
    line2: str | None = None
    city: str | None = None
    state: str | None = None
    postal_code: str | None = None
    county: str | None = None
    raw: str | None = None


class Letterhead(SnakeWireModel):
    name: str | None = None
    address: Address | None = None
    phone: str | None = None
    email: str | None = None


class SignatureBlock(SnakeWireModel):
    """Keyed exactly as a `filing_professional` body is (core's
    `SignatureBlock` says why)."""

    bar_number: str | None = None
    bar_state: str | None = None
    firm_name: str | None = None
    address: Address | None = None
    phone: str | None = None
    email: str | None = None
