"""The `/v1/firms` routes' shapes (routes/firms.py): `insolvia_core.firms`'
`firm_json` and `firm_user_json`, as the admin portal reads them
(apps/insolvia_admin/src/api/client.ts)."""

from __future__ import annotations

from typing import Literal

from insolvia_admin.api.schemas.base import SnakeWireModel, WireModel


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
    bar_number: str | None = None
    bar_state: str | None = None
    firm_name: str | None = None
    address: Address | None = None
    phone: str | None = None
    email: str | None = None


class Firm(WireModel):
    """The whole firm record (`firm_json`), provisioning metadata included:
    explicit nulls, never absent."""

    id: str
    name: str
    status: Literal["active", "suspended"]  # core.firms.FIRM_STATUSES
    created_at: str
    updated_at: str
    created_by: str | None
    created_by_email: str | None
    default_court: str | None
    default_division: str | None
    default_chapter: int | None
    letterhead: Letterhead | None


class FirmSummary(Firm):
    """A firm with its seat count, as the firm list and the firm page show it."""

    user_count: int


class Firms(WireModel):
    firms: list[FirmSummary]


class FirmUser(WireModel):
    """A firm's user, admin-shaped (`firm_user_json`). `permissions` is the
    STORED map, not the effective one."""

    subject: str
    email: str
    first_name: str
    last_name: str
    display_name: str
    role: str
    is_admin: bool
    access_all_cases: bool
    permissions: dict[str, str]
    status: Literal["active", "disabled"]  # core.firms.USER_STATUSES
    created_at: str
    updated_at: str
    signature_block: SignatureBlock | None


class FirmUsers(WireModel):
    users: list[FirmUser]


class FirstAdministrator(WireModel):
    """The firm's first administrator. `parse_firm_user_creation` owns the
    rules; `displayName` is the one-release legacy spelling of the pair."""

    email: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    display_name: str | None = None
    role: str | None = None


class FirmProvision(WireModel):
    """Provision a firm and its first administrator. `parse_firm_creation`
    owns the rules; `admin` absent is a per-field 400."""

    name: str | None = None
    admin: FirstAdministrator | None = None


class Provisioned(WireModel):
    firm: Firm
    admin: FirmUser


class FirmStatusUpdate(WireModel):
    """Suspend or reactivate — `status` is the only writable field."""

    status: str | None = None
