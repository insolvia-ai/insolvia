"""`GET /v1/cases/{caseId}/means-test` — the § 707(b) trace for one case
(issue #349), read-only.

The engine (core/cmi.py, core/means_test.py) used to run only inside packet
assembly, so the attorney learned whether the presumption arose when the
packet was assembled — too late to advise the client. This route runs the
same code path on demand (core/means_test_trace.py says exactly which
calls, and that it adds no arithmetic of its own) and returns the full
trace: CMI by line and column with the window it used, the median
comparison, and for an above-median debtor the B122A-2 lines and the
presumption result, every figure naming the rule or dataset release it came
from.

`VIEW_ONLY` on `CASES`, matching `/summary`: this reads the case's own
contents plus published federal tables, and grants nothing.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.errors import NotFoundError
from insolvia_core.firms import CASES, VIEW_ONLY

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute
from insolvia_api.api.schemas import means_test as wire
from insolvia_api.core.cmi import CmiLine, CmiResult
from insolvia_api.core.means_test import (
    PRESUMPTION_EXEMPTIONS,
    MeansTestResult,
    irs_family_size,
    irs_housing_family_size,
    median_household_size,
    presumption_exemption,
)
from insolvia_api.core.means_test_trace import MeansTestTrace, trace_means_test
from insolvia_api.core.packet_assembly import read_case_data, to_case_file

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["means test"])


def _cmi_line(line: CmiLine) -> wire.CmiLine:
    model = wire.CmiLine(
        category=line.category,
        label=line.label,
        total_received=line.total_received,
        monthly_average=line.monthly_average,
        citation=line.citation,
        note=line.note,
        entries=[
            wire.CmiEntry(
                received_on=e.received_on, amount=e.amount, description=e.description
            )
            for e in line.entries
        ],
    )
    extra: dict[str, str] = {}
    if line.gross_monthly_average is not None:
        extra["gross_monthly_average"] = line.gross_monthly_average
    if line.expenses_monthly_average is not None:
        extra["expenses_monthly_average"] = line.expenses_monthly_average
    return model.model_copy(update=extra) if extra else model


def _cmi(cmi: CmiResult) -> wire.Cmi:
    return wire.Cmi(
        window=wire.CmiWindow(
            filing_date=cmi.window.filing_date.isoformat(),
            start=cmi.window.start.isoformat(),
            end=cmi.window.end.isoformat(),
            months=list(cmi.window.months),
        ),
        columns=[
            wire.CmiColumn(
                column=c.column,
                lines=[_cmi_line(line) for line in c.lines],
                excluded=[_cmi_line(line) for line in c.excluded],
                monthly_total=c.monthly_total,
            )
            for c in cmi.columns
        ],
        combined_monthly_total=cmi.combined_monthly_total,
        annualized=cmi.annualized,
        gaps=[
            wire.CmiGap(employer=g.employer, months=list(g.months)) for g in cmi.gaps
        ],
        problems=list(cmi.problems),
    )


def _size(size: tuple[int, str] | None) -> wire.HouseholdSize:
    if size is None:
        return wire.HouseholdSize(value=None, source=None)
    return wire.HouseholdSize(value=size[0], source=size[1])


def _chapter_13(result: MeansTestResult | None) -> wire.Chapter13Verdict | None:
    """The Chapter 13 verdict (issue #365): the § 1325(b)(4) commitment
    period and whether § 1325(b)(3) requires Form 122C-2, with the
    § 1325(b)(2) disposable income when it does. `null` on a Chapter 7 trace
    and while the engine has not run."""
    if result is None or result.chapter != 13:
        return None
    commitment = result.commitment
    assert commitment is not None  # every Chapter 13 result carries one
    return wire.Chapter13Verdict(
        commitment_period_months=commitment.months,
        commitment_source=commitment.source,
        commitment_marital_adjustment=commitment.marital_adjustment,
        commitment_monthly_income=commitment.monthly_income,
        commitment_annualized_income=commitment.annualized_income,
        commitment_annual_median=commitment.annual_median,
        disposable_income_required=result.outcome == "above_median",
        monthly_disposable_income=result.disposable_income,
    )


def means_test(trace: MeansTestTrace) -> wire.MeansTest:
    """The trace as the wire carries it; `outcome` is `undetermined`, with
    the reasons in `problems`, when the engine refused."""
    inputs = trace.case.inputs
    # The Form 122A-1Supp exemptions are § 707(b)'s; a Chapter 13 trace
    # reports the entered flags but never applies one.
    exemption = presumption_exemption(inputs) if trace.case.chapter == 7 else None
    result = trace.result
    comparison = result.comparison if result is not None else None
    return wire.MeansTest(
        as_of=trace.as_of.isoformat(),
        as_of_source=trace.as_of_source,
        chapter=trace.case.chapter,
        release_ids=dict(trace.release_ids),
        jurisdiction=wire.Jurisdiction(
            state=trace.case.state or None,
            county=trace.case.county or None,
            district=trace.case.district,
        ),
        marital_filing_status=wire.MaritalFilingStatus(
            value=trace.marital_filing_status, source=trace.marital_source
        ),
        household=wire.MeansTestHousehold(
            people_under_65=inputs.people_under_65,
            people_65_or_older=inputs.people_65_or_older,
            median_household_size=_size(median_household_size(inputs)),
            irs_family_size=_size(irs_family_size(inputs)),
            irs_housing_family_size=_size(irs_housing_family_size(inputs)),
            children_under_18=trace.case.children_under_18,
        ),
        exemptions=wire.PresumptionExemptions(
            non_consumer_debts=inputs.non_consumer_debts is True,
            disabled_veteran=inputs.disabled_veteran is True,
            reservist_national_guard=inputs.reservist_national_guard is True,
            applied=exemption[0] if exemption is not None else None,
            rule=exemption[1] if exemption is not None else None,
            available=[flag for flag, _ in PRESUMPTION_EXEMPTIONS],
        ),
        cmi=_cmi(trace.case.cmi),
        debt=wire.Debt(
            priority_total=trace.case.priority_debt_total,
            nonpriority_unsecured_total=trace.case.nonpriority_unsecured_total,
        ),
        comparison=(
            wire.MedianComparison(
                state=comparison.state,
                household_size=comparison.household_size,
                monthly_cmi=comparison.monthly_cmi,
                annualized_cmi=comparison.annualized_cmi,
                annual_median=comparison.annual_median,
                above_median=comparison.above_median,
                source=comparison.source,
            )
            if comparison is not None
            else None
        ),
        outcome=result.outcome if result is not None else "undetermined",
        determined_by=result.determined_by if result is not None else None,
        lines=[
            wire.MeansTestLine(
                form=line.form,
                line=line.line,
                label=line.label,
                amount=line.amount,
                source=line.source,
            )
            for line in result.lines
        ]
        if result
        else [],
        chapter13=_chapter_13(result),
        problems=list(trace.problems),
    )


@router.get("/v1/cases/{case_id}/means-test", responses=responses(404))
def read_means_test(
    case_id: str,
    accessor: Annotated[Accessor, Depends(permitted(CASES, VIEW_ONLY))],
    deps: Deps,
) -> wire.MeansTest:
    """The means test as of the case's expected filing date.

    Always 200 with whichever figures resolved and a `problems` list
    explaining the rest — a case with no household entered yet is early,
    not broken, and an expected filing date the datasets do not yet cover
    is a fact about the entered date (core/means_test_trace.py says why
    that one differs from `/standards`).

    Reachability is resolved under the caller's accessor and logged either
    way, and an unreachable case answers the undistinguishing 404 the
    id-oracle rule requires.
    """
    case_store, debtor_store = deps.case_store, deps.debtor_store
    entity_store, access_log = deps.case_entity_store, deps.access_log
    if (
        case_store is None
        or debtor_store is None
        or entity_store is None
        or access_log is None
    ):
        raise RuntimeError(
            "case store, debtor store, entity store and access log are not composed"
        )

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

    # The whole case file, the way packet assembly reads it — the trace's
    # inputs (income history, claims, dependents, petition, means-test
    # inputs) span most of the collections, and one read path is what keeps
    # this endpoint and the packet reading the same records.
    case_file = to_case_file(
        read_case_data(case, debtor_store=debtor_store, entity_store=entity_store)
    )
    return means_test(trace_means_test(case_file))
