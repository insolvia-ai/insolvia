"""`/v1/cases/{caseId}/plan-calculation` — the Chapter 13 plan calculator.

Money is a two-place string and a rate an unrounded decimal string; a figure
that could not be computed is `null`, never absent, so no field here takes a
default.
"""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class CommitmentPeriod(WireModel):
    months: int | None
    source: str | None


class ScheduledPayment(WireModel):
    month: int
    payment: str


class PlanLumpSum(WireModel):
    month: int
    amount: str
    description: str | None


class Funding(WireModel):
    term_months: int | None
    term_source: str | None
    base_payment: str | None
    base_source: str | None
    schedule: list[ScheduledPayment]
    lump_sums: list[PlanLumpSum]
    total: str


class PayoutRow(WireModel):
    key: str
    label: str
    claim_id: str | None
    treatment: str | None
    allowed: str
    monthly_payment: str | None
    rate: str | None
    principal: str
    interest: str
    payout: str
    first_month: int | None
    last_month: int | None
    months_paid: int
    unpaid: str
    source: str


class ClassSummary(WireModel):
    key: str
    label: str
    allowed: str
    principal: str
    interest: str
    payout: str
    unpaid: str
    first_month: int | None
    last_month: int | None
    rows: list[PayoutRow]


class PoolClaim(WireModel):
    claim_id: str
    label: str
    amount: str
    source: str


class Unsecured(WireModel):
    pool: list[PoolClaim]
    pool_total: str
    target: str | None
    target_source: str | None
    percentage: str | None


class Sourced(WireModel):
    amount: str
    source: str


class Feasibility(WireModel):
    feasible: bool | None
    total_funding: str
    total_distributed: str
    surplus: str
    shortfall: str
    reasons: list[str]
    schedule_j_excess: Sourced | None
    exceeds_schedule_j: bool | None


class LiquidationAsset(WireModel):
    asset_id: str
    description: str | None
    value: str
    liens: str
    exempt: str
    unexempt: str


class Liquidation(WireModel):
    """The § 1325(a)(4) hypothetical Chapter 7."""

    assets: list[LiquidationAsset]
    property_total: str
    liens_total: str
    exemptions_total: str
    unexempt_total: str
    trustee_commission: str
    trustee_commission_rule: str
    other_costs: str
    other_costs_source: str
    priority_total: str
    available: str
    pool: list[PoolClaim]
    pool_total: str
    percentage: str | None


class BestInterests(WireModel):
    plan_percentage: str | None
    liquidation_percentage: str | None
    plan_unsecured_value: str
    present_value_rate: str | None
    passes: bool | None
    rule: str


class PlanCalculation(WireModel):
    plan_present: bool
    chapter: int
    commitment_period: CommitmentPeriod
    funding: Funding
    trustee_percentage: str | None
    classes: list[ClassSummary]
    unsecured: Unsecured
    feasibility: Feasibility
    liquidation: Liquidation
    best_interests: BestInterests
    warnings: list[str]
    problems: list[str]


class PlanScenario(WireModel):
    """One unsaved alternative. `plan` is the `plans` record's own body,
    validated by its own parser (`parse_plan`) exactly as the collection
    route validates it; its fields are that record's, not this route's."""

    label: str | None = None
    plan: dict[str, object] | None = None


class PlanScenarios(WireModel):
    scenarios: list[PlanScenario] | None = None


class ScenarioResult(WireModel):
    label: str | None
    calculation: PlanCalculation


class ScenarioResults(WireModel):
    scenarios: list[ScenarioResult]
