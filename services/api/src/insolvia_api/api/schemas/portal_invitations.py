"""`/v1/cases/{case_id}/portal/...` — the FIRM side of the client portal."""

from __future__ import annotations

from pydantic import ConfigDict

from insolvia_api.api.schemas.base import WireModel


class PortalClient(WireModel):
    """What a firm user sees of a client on their case — never shown to the
    client themselves."""

    subject: str
    email: str
    display_name: str
    roles: list[str]
    status: str
    invited_by: str
    created_at: str
    updated_at: str


class PortalClients(WireModel):
    clients: list[PortalClient]


class Invitation(WireModel):
    """`{email, displayName, roles?}`. Unknown keys are kept, not ignored:
    `insolvia_core.clients.parse_invitation` refuses them, because a caller
    sending `caseId` or `subject` believes it controls something it does not."""

    model_config = ConfigDict(extra="allow")

    email: str | None = None
    display_name: str | None = None
    roles: list[str] | None = None
