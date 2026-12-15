"""`GET` and `PATCH /v1/me`."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.firm import Letterhead, SignatureBlock


class MeFirm(WireModel):
    id: str
    name: str
    role: str
    # The two halves a client edits, and the composed string a client
    # renders (`full_name` is its only author). Both halves may be `""`:
    # "never recorded", which the client's first-run prompt keys on.
    first_name: str
    last_name: str
    display_name: str
    is_admin: bool
    access_all_cases: bool
    # The EFFECTIVE map, not the stored one (the route says why).
    permissions: dict[str, str]
    # The firm's defaults and the caller's own signature block (issue #360):
    # explicit nulls, never absent.
    default_court: str | None
    default_division: str | None
    default_chapter: int | None
    letterhead: Letterhead | None
    signature_block: SignatureBlock | None


class Me(WireModel):
    subject: str
    # A Cognito-generated UUID, not an address: never display it.
    username: str | None
    client_id: str
    scopes: list[str]
    expires_at: int | None
    # Left out — not null — for a signed-in caller in no firm.
    firm: MeFirm | None = None


class MeUpdate(WireModel):
    """Your own name and signature block. Typed, not ruled:
    `insolvia_core.firms.parse_self_update` owns the rules and the per-field
    messages, and reads which keys were SENT — `signatureBlock: null` clears."""

    first_name: str | None = None
    last_name: str | None = None
    # A client still sending the pre-split single name.
    display_name: str | None = None
    signature_block: SignatureBlock | None = None
