"""`GET /v1/cases/{case_id}/summary`.

`Problem` (the completeness gate's finding) and `Liens` are sent by other
routes too — the packets, forms-hub and liens routes, still on Flask. They
are written here because this is the first route to move that sends them;
whichever of those moves later imports them from here (or moves them to the
module of the domain that owns them, if that turns out to be a route group
of its own)."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class Problem(WireModel):
    """One thing the completeness gate refuses (`problem_json`)."""

    source: str
    message: str
    # Which record and which of its fields, when the problem has one.
    item_id: str | None = None
    field: str | None = None


class ClaimLien(WireModel):
    """Money is a two-place string, never a JSON number. Absent members are
    left out, not sent as null (`claim_lien_json`)."""

    claim_id: str
    senior_liens: str
    unsecured_source: str
    asset_id: str | None = None
    lien_position: int | None = None
    amount: str | None = None
    collateral_description: str | None = None
    collateral_value: str | None = None
    secured_amount: str | None = None
    unsecured_amount: str | None = None


class AssetLiens(WireModel):
    asset_id: str
    claim_ids: list[str]
    secured_total: str


class Liens(WireModel):
    claims: list[ClaimLien]
    assets: list[AssetLiens]


class CaseTotals(WireModel):
    """Money as STRINGS, never JSON numbers: these are Decimals on a
    bankruptcy filing, and `1234.05` does not survive a trip through an IEEE
    double unchanged — the same reason `ClaimBody.amount` is a `str` in the
    domain. The client renders what it is given and does no arithmetic."""

    real_estate: str
    personal_property: str
    assets: str
    total_exempt: str
    total_non_exempt: str
    secured: str
    priority_unsecured: str
    nonpriority_unsecured: str
    liabilities: str
    monthly_income: str
    monthly_expenses: str
    monthly_excess: str


class CaseSummary(WireModel):
    ready_to_file: bool
    problems: list[Problem]
    totals: CaseTotals
    liens: Liens
