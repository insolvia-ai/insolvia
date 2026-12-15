"""The firm's shapes: the letterhead and signature block `/v1/me` carries,
and the `/v1/firm` routes' own."""

from __future__ import annotations

from pydantic import StrictBool, StrictInt

from insolvia_api.api.schemas.base import SnakeWireModel, WireModel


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


# --- `/v1/firm`: the firm's own record and its staff (routes/firm.py) ---


class FirmDefaults(WireModel):
    """The firm's defaults and letterhead, as every firm response carries
    them (issue #360): explicit nulls, never absent."""

    default_court: str | None
    default_division: str | None
    default_chapter: int | None
    letterhead: Letterhead | None


class Firm(FirmDefaults):
    """The firm as its OWN members see it — no provisioning metadata
    (`insolvia_core.firms.firm_summary_json` says why)."""

    id: str
    name: str
    status: str
    created_at: str
    updated_at: str


class FirmUpdate(WireModel):
    """Rename the firm, set its defaults or letterhead. Typed, not ruled:
    `insolvia_core.firms.parse_firm_update` reads which keys were sent."""

    name: str | None = None
    default_court: str | None = None
    default_division: str | None = None
    default_chapter: StrictInt | None = None
    letterhead: Letterhead | None = None


class Colleague(WireModel):
    """A colleague as anyone in the firm may see them: enough to turn a
    subject into a name, and the signature block the petition screen needs."""

    subject: str
    first_name: str
    last_name: str
    display_name: str
    role: str
    signature_block: SignatureBlock | None


class FirmDirectory(WireModel):
    people: list[Colleague]


class FirmUser(Colleague):
    """The whole record, for the firm's administrators. `permissions` is the
    STORED map, not the effective one (`firm_user_json` says why)."""

    email: str
    is_admin: bool
    access_all_cases: bool
    permissions: dict[str, str]
    status: str
    created_at: str
    updated_at: str


class FirmUsers(WireModel):
    users: list[FirmUser]


class FirmUserCreation(WireModel):
    """Add a colleague. `parse_firm_user_creation` owns the rules."""

    email: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    # A client still sending the pre-split single name.
    display_name: str | None = None
    role: str | None = None
    is_admin: StrictBool | None = None
    access_all_cases: StrictBool | None = None
    permissions: dict[str, str] | None = None


class FirmUserUpdate(FirmUserCreation):
    """Change a colleague. `parse_firm_user_update` reads which keys were sent."""

    status: str | None = None
    signature_block: SignatureBlock | None = None
