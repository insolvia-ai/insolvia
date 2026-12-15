"""Portal access — the FIRM side of the client portal (#501): the client's
access on `/v1/firm/clients/{client_id}/portal/...`, and the case's panel
and per-case facts on `/v1/cases/{case_id}/portal/...`."""

from __future__ import annotations

from pydantic import StrictBool

from insolvia_api.api.schemas.base import WireModel


class PortalAccess(WireModel):
    """A client's portal login as the firm sees it
    (`insolvia_core.portal_access.access_json`) — never shown to the client."""

    subject: str
    email: str
    status: str
    invited_by: str
    created_at: str
    updated_at: str


class ClientPortal(WireModel):
    """A client and their portal access — null before the first invitation."""

    client_id: str
    portal: PortalAccess | None


class PortalClient(WireModel):
    """One debtor on the case, with their client's access and this case's
    facts for them."""

    filing_role: str
    client_id: str
    portal: PortalAccess | None
    hidden: bool
    shared_login: bool


class PortalClients(WireModel):
    clients: list[PortalClient]


class PortalVisibility(WireModel):
    """`{"hidden": true|false}` — strictly a boolean; absent is the route's
    field error."""

    hidden: StrictBool | None = None


class PortalVisibilityState(WireModel):
    client_id: str
    hidden: bool


class SharedLoginChoice(WireModel):
    """`{"clientId": …}` — whose login answers for both debtors."""

    client_id: str | None = None


class SharedLogin(WireModel):
    client_id: str
    shared_login: bool
