"""`/v1/cases/{case_id}/debtors` — a case's debtors (`debtor_json`).
Snake_case and pruned, like the collections' records."""

from __future__ import annotations

from insolvia_core import debtors as core

from insolvia_api.api.schemas.case_entities import (
    PersonName,
    ProvenanceEntry,
    Record,
    matching,
)
from insolvia_api.api.schemas.firm import Address


class OtherName(Record):
    """A name used in the last eight years (B101 line 2)."""

    id: str | None = None
    given: str | None = None
    middle: str | None = None
    surname: str | None = None
    business_name: str | None = None


class Venue(Record):
    basis: str | None = None
    explanation: str | None = None


class CreditCounseling(Record):
    status: str | None = None
    exemption_reason: str | None = None


class DebtorBody(Record):
    """The questionnaire's fields — what a client writes and reads back."""

    name: PersonName | None = None
    other_names_used: list[OtherName] | None = None
    employer_ids: list[str] | None = None
    residence_address: Address | None = None
    mailing_address: Address | None = None
    phone: str | None = None
    mobile: str | None = None
    email: str | None = None
    venue: Venue | None = None
    credit_counseling: CreditCounseling | None = None
    signed_at: str | None = None


class TaxIdView(Record):
    """The last-four VIEW: the only tax-id representation any response
    carries. Echo it back to keep the stored number."""

    kind: str
    last_four: str


class Debtor(DebtorBody):
    id: str
    case_id: str
    filing_role: str
    created_at: str
    updated_at: str
    provenance: dict[str, ProvenanceEntry]
    tax_id: TaxIdView | None = None
    # The firm client this debtor was copied from, when there is one.
    client_id: str | None = None
    # Where this copy and the client record now disagree; only for a caller
    # who may see the firm's clients. `[]` is an answer: identical.
    differs_from_client: list[str] | None = None


class Debtors(Record):
    # In the order the forms print them.
    debtors: list[Debtor]


class TaxIdInput(Record):
    """`{kind, value}` for a number being entered, `{kind, last_four}` to
    keep the stored one (`insolvia_core.tax_ids.parse_tax_id`)."""

    kind: str | None = None
    value: str | None = None
    last_four: str | None = None


class DebtorDraft(DebtorBody):
    """`PUT …/debtors/{filing_role}`: the whole record. Typed, not ruled:
    `parse_debtor` owns the rules and the per-field messages."""

    tax_id: TaxIdInput | None = None
    provenance: dict[str, ProvenanceEntry] | None = None


class ClientLink(Record):
    """`PUT …/debtors/{filing_role}/client`."""

    client_id: str | None = None


matching(core.OtherName, OtherName)
matching(core.Venue, Venue)
matching(core.CreditCounseling, CreditCounseling)
# Every field of the stored record is on the wire but the denormalised sort
# key; a new one fails the service's start until it is added here.
_UNSENT = {"case_created_at"}
_missing = set(core.Debtor.__dataclass_fields__) - _UNSENT - set(Debtor.model_fields)
if _missing:
    raise TypeError(f"Debtor does not name {_missing}")
