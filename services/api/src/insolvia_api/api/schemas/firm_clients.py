"""`/v1/firm/clients` — the firm's client directory (ADR 0022). Snake_case on
the wire, as `insolvia_core.firm_clients` stores and sends it; an absent
optional member is left out, never sent as null."""

from __future__ import annotations

from typing import Any

from insolvia_api.api.schemas.base import SnakeWireModel
from insolvia_api.api.schemas.firm import Address


class PersonName(SnakeWireModel):
    given: str | None = None
    middle: str | None = None
    surname: str | None = None
    suffix: str | None = None


class OtherName(SnakeWireModel):
    """An 8-year-lookback alias, addressed by its own id."""

    id: str
    given: str | None = None
    middle: str | None = None
    surname: str | None = None
    business_name: str | None = None


class FirmClient(SnakeWireModel):
    id: str
    status: str
    created_at: str
    updated_at: str
    created_by: str
    # `{}` when neither half is stored yet.
    name: PersonName
    other_names_used: list[OtherName] | None = None
    date_of_birth: str | None = None
    residence_address: Address | None = None
    mailing_address: Address | None = None
    phone: str | None = None
    mobile: str | None = None
    email: str | None = None
    lead_source: str | None = None
    referred_by: str | None = None
    first_retained_at: str | None = None
    # The one tax-id member a response carries; never the number.
    tax_id_last_four: str | None = None
    # The survivor this client was merged into.
    merged_into: str | None = None
    # Only while a prospect.
    prospect_stage: str | None = None


class FirmClients(SnakeWireModel):
    clients: list[FirmClient]


class ClientCase(SnakeWireModel):
    filing_role: str
    # shortcut: the case in `GET /v1/cases/<id>`'s shape, untyped here; use
    # the cases group's model once `routes/cases.py` moves (ADR 0031).
    case: dict[str, Any]


class ClientCases(SnakeWireModel):
    cases: list[ClientCase]


class MergedClients(SnakeWireModel):
    client: FirmClient
    merged: FirmClient


class OtherNameInput(SnakeWireModel):
    id: str | None = None
    given: str | None = None
    middle: str | None = None
    surname: str | None = None
    business_name: str | None = None


class FirmClientSave(SnakeWireModel):
    """The whole editable record, for POST and PUT alike.
    `insolvia_core.firm_clients.parse_firm_client` owns the rules."""

    name: PersonName | None = None
    other_names_used: list[OtherNameInput] | None = None
    date_of_birth: str | None = None
    residence_address: Address | None = None
    mailing_address: Address | None = None
    phone: str | None = None
    mobile: str | None = None
    email: str | None = None
    lead_source: str | None = None
    referred_by: str | None = None
    first_retained_at: str | None = None
    # Declared only so the parser sees them and refuses them: a client's tax
    # id is entered on a case, never here.
    tax_id: Any = None
    tax_id_ref: Any = None
    tax_id_last_four: Any = None


class ClientStatusChange(SnakeWireModel):
    status: str | None = None


class ProspectStageChange(SnakeWireModel):
    # Sent as null to take a prospect out of the funnel.
    prospect_stage: str | None = None


class ClientMerge(SnakeWireModel):
    merged_client_id: str | None = None
