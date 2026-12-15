"""`GET /v1/cases/{caseId}/summary` — one case from above.

The case overview's whole read. It exists as ONE endpoint rather than as
fields bolted onto `GET /v1/cases/{id}` because it is expensive in a way the
case record is not: every total is computed from the case's collections, so
this reads all of them, and a caller who only wanted the chapter and district
should not pay for that.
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
from insolvia_api.api.schemas import case_summary as wire
from insolvia_api.api.schemas.liens import Liens
from insolvia_api.core.case_summary import summarise
from insolvia_api.core.liens import liens_json
from insolvia_api.core.packet_assembly import problem_json, read_case_data

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["cases"])


@router.get("/v1/cases/{case_id}/summary", responses=responses(404))
def read_case_summary(
    case_id: str,
    accessor: Annotated[Accessor, Depends(permitted(CASES, VIEW_ONLY))],
    deps: Deps,
) -> wire.CaseSummary:
    """What this case is worth, what it owes, and whether it could be filed.

    `readyToFile` and `problems` come from the SAME completeness gate packet
    assembly runs, not from a cheaper approximation — an overview that says
    "ready" over a case the assembler then refuses is worse than one that says
    nothing at all.

    `VIEW_ONLY` on `CASES`, matching the packets route: this is a read of the
    case's own contents and grants nothing. Reachability is resolved under the
    caller's accessor and logged either way, and an unreachable case answers
    the undistinguishing 404 the id-oracle rule requires.
    """
    if (
        deps.case_store is None
        or deps.debtor_store is None
        or deps.case_entity_store is None
        or deps.access_log is None
    ):
        raise RuntimeError(
            "case store, debtor store, entity store and access log are not composed"
        )

    case = deps.case_store.get(case_id, accessor=accessor)
    deps.access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action="case.read",
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        raise NotFoundError("case not found")

    summary = summarise(
        read_case_data(
            case,
            debtor_store=deps.debtor_store,
            entity_store=deps.case_entity_store,
        )
    )
    totals = summary.totals
    return wire.CaseSummary(
        ready_to_file=summary.ready_to_file,
        problems=[
            wire.Problem.model_validate(problem_json(p)) for p in summary.problems
        ],
        totals=wire.CaseTotals(
            real_estate=str(totals.real_estate),
            personal_property=str(totals.personal_property),
            assets=str(totals.assets),
            total_exempt=str(totals.total_exempt),
            total_non_exempt=str(totals.total_non_exempt),
            secured=str(totals.secured),
            priority_unsecured=str(totals.priority_unsecured),
            nonpriority_unsecured=str(totals.nonpriority_unsecured),
            liabilities=str(totals.liabilities),
            monthly_income=str(totals.monthly_income),
            monthly_expenses=str(totals.monthly_expenses),
            monthly_excess=str(totals.monthly_excess),
        ),
        liens=Liens.model_validate(liens_json(summary.liens)),
    )
