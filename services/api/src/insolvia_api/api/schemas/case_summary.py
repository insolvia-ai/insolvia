"""`GET /v1/cases/{case_id}/summary`.

`Liens` is the liens route's model (schemas/liens.py); the summary sends
the same shape."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.liens import Liens


class Problem(WireModel):
    """One thing the completeness gate refuses (`problem_json`)."""

    source: str
    message: str
    # Which record and which of its fields, when the problem has one.
    item_id: str | None = None
    field: str | None = None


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
