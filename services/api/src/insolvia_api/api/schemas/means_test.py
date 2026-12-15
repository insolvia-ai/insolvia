"""`GET /v1/cases/{caseId}/means-test` — the § 707(b) trace.

Money is a string throughout, as the engine computes it. An optional figure
is `null`, never absent: the screen labels every box, so every field here is
declared without a default (the `/standards` rule) — except a CMI line's
business/rental averages, which only those lines carry.
"""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class Jurisdiction(WireModel):
    state: str | None
    county: str | None
    district: str


class MaritalFilingStatus(WireModel):
    value: str | None
    source: str


class HouseholdSize(WireModel):
    """A size and where it came from; `null` in both until the inputs can
    answer it."""

    value: int | None
    source: str | None


class MeansTestHousehold(WireModel):
    people_under_65: int | None
    people_65_or_older: int | None
    median_household_size: HouseholdSize
    irs_family_size: HouseholdSize
    irs_housing_family_size: HouseholdSize
    children_under_18: int


class PresumptionExemptions(WireModel):
    non_consumer_debts: bool
    disabled_veteran: bool
    reservist_national_guard: bool
    applied: str | None
    rule: str | None
    available: list[str]


class CmiEntry(WireModel):
    received_on: str
    amount: str
    description: str


class CmiLine(WireModel):
    category: str
    label: str
    total_received: str
    monthly_average: str
    citation: str
    note: str
    entries: list[CmiEntry]
    # Business and rental lines only.
    gross_monthly_average: str | None = None
    expenses_monthly_average: str | None = None


class CmiColumn(WireModel):
    column: str
    lines: list[CmiLine]
    excluded: list[CmiLine]
    monthly_total: str


class CmiWindow(WireModel):
    filing_date: str
    start: str
    end: str
    months: list[str]


class CmiGap(WireModel):
    employer: str
    months: list[str]


class Cmi(WireModel):
    window: CmiWindow
    columns: list[CmiColumn]
    combined_monthly_total: str
    annualized: str
    gaps: list[CmiGap]
    problems: list[str]


class Debt(WireModel):
    priority_total: str
    nonpriority_unsecured_total: str


class MedianComparison(WireModel):
    state: str
    household_size: int
    monthly_cmi: str
    annualized_cmi: str
    annual_median: str
    above_median: bool
    source: str


class MeansTestLine(WireModel):
    form: str
    line: str
    label: str
    amount: str
    source: str


class Chapter13Verdict(WireModel):
    commitment_period_months: int
    commitment_source: str
    commitment_marital_adjustment: str
    commitment_monthly_income: str
    commitment_annualized_income: str
    commitment_annual_median: str
    disposable_income_required: bool
    monthly_disposable_income: str | None


class MeansTest(WireModel):
    as_of: str
    as_of_source: str
    chapter: int
    release_ids: dict[str, str]
    jurisdiction: Jurisdiction
    marital_filing_status: MaritalFilingStatus
    household: MeansTestHousehold
    exemptions: PresumptionExemptions
    cmi: Cmi
    debt: Debt
    comparison: MedianComparison | None
    outcome: str
    determined_by: str | None
    lines: list[MeansTestLine]
    chapter13: Chapter13Verdict | None
    problems: list[str]
