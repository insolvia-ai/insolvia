"""`/v1/cases/{caseId}/plan-calculation` — the Chapter 13 plan calculator
(issue 16.2 / #366): the waterfall, feasibility and the § 1325(a)(4)
liquidation test, for the case's stored plan (GET) or for unsaved
alternatives (POST).

WHY THE PLAN ITSELF IS NOT HERE. The proposal is an ordinary case record —
`plans`, registered in `insolvia_core.case_collections` — written through
the generic collection routes with provenance like every other confirmed
value. This module only computes; neither verb writes.

WHY SCENARIOS ARE A POST THAT WRITES NOTHING. Comparing alternatives means
running the calculator over proposals nobody has confirmed. Storing them
would put unconfirmed figures in the case (the confirm-before-entry
invariant); sending them in the body keeps them the preparer's scratch
work. Each is parsed by the record's own parser (`parse_plan`), so a
scenario the calculator accepts is one the collection route would store —
adopting it is a PUT of the same body with its provenance. The body is
POST rather than a GET query because a plan is a nested document.

`VIEW_ONLY` on `CASES` for both verbs, matching `/means-test`: they read the
case and grant nothing.
"""

from __future__ import annotations

import logging
from collections.abc import Mapping, Sequence
from datetime import date
from typing import Annotated, Final

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.cases import Case
from insolvia_core.errors import FieldValidationError, NotFoundError, ValidationError
from insolvia_core.fields import text
from insolvia_core.firms import CASES, VIEW_ONLY
from insolvia_core.plans import PLAN, PlanBody, parse_plan
from insolvia_core.ports import AccessLog, CaseEntityStore, CaseStore, DebtorStore

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import plan as wire
from insolvia_api.core.chapter13_plan import (
    ClassSummary,
    PayoutRow,
    PlanCalculation,
    PlanInputs,
    PoolClaim,
    build_plan_inputs,
    calculate_plan,
    money_text,
    rate_text,
)
from insolvia_api.core.exemption_analysis import ExemptionCase
from insolvia_api.core.packet_assembly import read_case_data, to_case_file

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["plan"])

MAX_REQUEST_BYTES: Final = 256 * 1024
# Enough to compare a handful of alternatives side by side; each one runs
# the whole waterfall.
MAX_SCENARIOS: Final = 5


def _row(row: PayoutRow) -> wire.PayoutRow:
    return wire.PayoutRow(
        key=row.key,
        label=row.label,
        claim_id=row.claim_id,
        treatment=row.treatment,
        allowed=money_text(row.allowed),
        monthly_payment=money_text(row.monthly_payment),
        rate=rate_text(row.rate),
        principal=money_text(row.principal),
        interest=money_text(row.interest),
        payout=money_text(row.payout),
        first_month=row.first_month,
        last_month=row.last_month,
        months_paid=row.months_paid,
        unpaid=money_text(row.unpaid),
        source=row.source,
    )


def _class(summary: ClassSummary) -> wire.ClassSummary:
    return wire.ClassSummary(
        key=summary.key,
        label=summary.label,
        allowed=money_text(summary.allowed),
        principal=money_text(summary.principal),
        interest=money_text(summary.interest),
        payout=money_text(summary.principal + summary.interest),
        unpaid=money_text(summary.unpaid),
        first_month=summary.first_month,
        last_month=summary.last_month,
        rows=[_row(row) for row in summary.rows],
    )


def _pool(claim: PoolClaim) -> wire.PoolClaim:
    return wire.PoolClaim(
        claim_id=claim.claim_id,
        label=claim.label,
        amount=money_text(claim.amount),
        source=claim.source,
    )


def plan_calculation(calc: PlanCalculation) -> wire.PlanCalculation:
    funding = calc.funding
    feasibility = calc.feasibility
    liquidation = calc.liquidation
    best = calc.best_interests
    excess = feasibility.schedule_j_excess
    return wire.PlanCalculation(
        plan_present=calc.plan_present,
        chapter=calc.chapter,
        commitment_period=wire.CommitmentPeriod(
            months=calc.commitment_months, source=calc.commitment_source
        ),
        funding=wire.Funding(
            term_months=funding.term_months,
            term_source=funding.term_source,
            base_payment=money_text(funding.base_payment),
            base_source=funding.base_source,
            schedule=[
                wire.ScheduledPayment(month=month, payment=money_text(payment))
                for month, payment in funding.schedule
            ],
            lump_sums=[
                wire.PlanLumpSum(
                    month=month, amount=money_text(value), description=description
                )
                for month, value, description in funding.lump_sums
            ],
            total=money_text(funding.total),
        ),
        trustee_percentage=rate_text(calc.trustee_percentage),
        classes=[_class(summary) for summary in calc.classes],
        unsecured=wire.Unsecured(
            pool=[_pool(claim) for claim in calc.unsecured_pool],
            pool_total=money_text(calc.unsecured_pool_total),
            target=money_text(calc.unsecured_target),
            target_source=calc.unsecured_target_source,
            percentage=money_text(calc.unsecured_percentage),
        ),
        feasibility=wire.Feasibility(
            feasible=feasibility.feasible,
            total_funding=money_text(feasibility.total_funding),
            total_distributed=money_text(feasibility.total_distributed),
            surplus=money_text(feasibility.surplus),
            shortfall=money_text(feasibility.shortfall),
            reasons=list(feasibility.reasons),
            schedule_j_excess=(
                wire.Sourced(amount=money_text(excess.amount), source=excess.source)
                if excess is not None
                else None
            ),
            exceeds_schedule_j=feasibility.exceeds_schedule_j,
        ),
        liquidation=wire.Liquidation(
            assets=[
                wire.LiquidationAsset(
                    asset_id=row.asset_id,
                    description=row.description,
                    value=money_text(row.value),
                    liens=money_text(row.liens),
                    exempt=money_text(row.exempt),
                    unexempt=money_text(row.unexempt),
                )
                for row in liquidation.assets
            ],
            property_total=money_text(liquidation.property_total),
            liens_total=money_text(liquidation.liens_total),
            exemptions_total=money_text(liquidation.exemptions_total),
            unexempt_total=money_text(liquidation.unexempt_total),
            trustee_commission=money_text(liquidation.trustee_commission),
            trustee_commission_rule=liquidation.trustee_commission_rule,
            other_costs=money_text(liquidation.other_costs),
            other_costs_source=liquidation.other_costs_source,
            priority_total=money_text(liquidation.priority_total),
            available=money_text(liquidation.available),
            pool=[_pool(claim) for claim in liquidation.pool],
            pool_total=money_text(liquidation.pool_total),
            percentage=money_text(liquidation.percentage),
        ),
        best_interests=wire.BestInterests(
            plan_percentage=money_text(best.plan_percentage),
            liquidation_percentage=money_text(best.liquidation_percentage),
            plan_unsecured_value=money_text(best.plan_unsecured_value),
            present_value_rate=rate_text(best.present_value_rate),
            passes=best.passes,
            rule=best.rule,
        ),
        warnings=list(calc.warnings),
        problems=list(calc.problems),
    )


def _stores(
    deps: ApiDependencies,
) -> tuple[CaseStore, DebtorStore, CaseEntityStore, AccessLog]:
    if (
        deps.case_store is None
        or deps.debtor_store is None
        or deps.case_entity_store is None
        or deps.access_log is None
    ):
        raise RuntimeError(
            "case store, debtor store, entity store and access log are not composed"
        )
    return deps.case_store, deps.debtor_store, deps.case_entity_store, deps.access_log


def reachable_case(
    case_id: str,
    accessor: Annotated[Accessor, Depends(permitted(CASES, VIEW_ONLY))],
    deps: Deps,
) -> Case:
    """A dependency, so it runs before the body cap and the body's own
    checks: a 400 is never an oracle for a case id the caller cannot see."""
    case_store, _debtors, _entities, access_log = _stores(deps)
    case = case_store.get(case_id, accessor=accessor)
    access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action="case.read",
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        raise NotFoundError("case not found")
    return case


ReachableCase = Annotated[Case, Depends(reachable_case)]


def _inputs(
    case: Case, deps: ApiDependencies
) -> tuple[PlanInputs, PlanBody | None, int]:
    """The case read once — the whole file, the way packet assembly and the
    means-test route read it — and the stored plan with how many exist."""
    _cases, debtor_store, entity_store, _log = _stores(deps)
    data = read_case_data(case, debtor_store=debtor_store, entity_store=entity_store)
    exemptions = ExemptionCase(
        case=case,
        debtors=data.debtors,
        petition=data.petitions[0].body if data.petitions else None,
        assets=tuple((e.id, e.body) for e in data.assets),
        claims=tuple((e.id, e.body) for e in data.claims),
        exemptions=tuple((e.id, e.body) for e in data.exemptions),
        sofa_entries=tuple(e.body for e in data.sofa_entries),
    )
    inputs = build_plan_inputs(to_case_file(data), exemptions, today=date.today())
    plans = entity_store.list_for_case(case.id, PLAN)
    return inputs, (plans[0].body if plans else None), len(plans)


@router.get("/v1/cases/{case_id}/plan-calculation", responses=responses(404))
def read_plan_calculation(case: ReachableCase, deps: Deps) -> wire.PlanCalculation:
    """The stored plan's figures. Always 200 on a reachable case: a case with
    no plan yet still gets its liquidation floor, and every missing input is
    a `problem` beside whatever did compute."""
    inputs, plan, count = _inputs(case, deps)
    calculation = plan_calculation(calculate_plan(inputs, plan))
    if count > 1:
        # The packet gate owns the cardinality (#367 refuses to assemble
        # with a second plan); the calculator says which record it read
        # rather than refusing.
        warning = f"This case has {count} plan records; the first created is used."
        calculation = calculation.model_copy(
            update={"warnings": [warning, *calculation.warnings]}
        )
    return calculation


def _scenarios(payload: object) -> list[tuple[str | None, PlanBody]]:
    if not isinstance(payload, Mapping):
        raise ValidationError("request body must be a JSON object")
    raw = payload.get("scenarios")
    if not isinstance(raw, Sequence) or isinstance(raw, (str, bytes)) or not raw:
        raise FieldValidationError({"scenarios": "Must be a non-empty list."})
    if len(raw) > MAX_SCENARIOS:
        raise FieldValidationError(
            {"scenarios": f"At most {MAX_SCENARIOS} scenarios at a time."}
        )
    errors: dict[str, str] = {}
    parsed: list[tuple[str | None, PlanBody]] = []
    for index, scenario in enumerate(raw):
        path = f"scenarios[{index}]"
        if not isinstance(scenario, Mapping):
            errors[path] = "Must be an object."
            continue
        label = text(scenario.get("label"), f"{path}.label", errors)
        plan = scenario.get("plan")
        if not isinstance(plan, Mapping):
            errors[f"{path}.plan"] = "Must be an object."
            continue
        try:
            parsed.append((label, parse_plan(plan)))
        except FieldValidationError as error:
            for field_path, message in error.fields.items():
                errors[f"{path}.plan.{field_path}"] = message
    if errors:
        raise FieldValidationError(errors)
    return parsed


@router.post("/v1/cases/{case_id}/plan-calculation", responses=responses(404))
def calculate_plan_scenarios(
    case: ReachableCase,
    # A parameter, not `dependencies=[...]`, which would run before the case:
    # FastAPI resolves route-level dependencies first.
    _cap: Annotated[None, Depends(max_body(MAX_REQUEST_BYTES))],
    body: wire.PlanScenarios,
    deps: Deps,
) -> wire.ScenarioResults:
    """Unsaved alternatives, each calculated against the same case.
    Reachability is resolved first, so a 400 is never an oracle for a case
    id the caller cannot see; the body is parsed before the case's records
    are read, so a malformed request costs no collection reads."""
    scenarios = _scenarios(body.model_dump(by_alias=True, exclude_unset=True))
    inputs, _plan, _count = _inputs(case, deps)
    return wire.ScenarioResults(
        scenarios=[
            wire.ScenarioResult(
                label=label,
                calculation=plan_calculation(calculate_plan(inputs, plan)),
            )
            for label, plan in scenarios
        ]
    )
