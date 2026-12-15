"""`GET /v1/cases/{caseId}/standards` — the IRS National and Local Standards
for a case's jurisdiction and household (issue #348, the income-and-expenses
workbench), read-only.

`VIEW_ONLY` on `CASES`, matching `/summary`: this reads facts the caller can
already see (the debtors, the dependents) plus a published federal table, and
grants nothing.
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.errors import NotFoundError
from insolvia_core.expenses import DEPENDENT
from insolvia_core.firms import CASES, VIEW_ONLY

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute
from insolvia_api.api.schemas import standards as wire
from insolvia_api.core.standards import StandardsResult, resolve_standards

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["standards"])


def standards(result: StandardsResult) -> wire.Standards:
    return wire.Standards(
        as_of=result.as_of.isoformat(),
        state=result.state,
        county=result.county,
        household_size=result.household_size,
        jurisdiction_source=result.jurisdiction_source,
        national_standards=wire.NationalStandards(
            release_id=result.national_release_id,
            allowance=result.national_allowance,
            oop_healthcare_under_65=result.oop_healthcare_under_65,
            oop_healthcare_65_and_older=result.oop_healthcare_65_and_older,
        ),
        local_standards=wire.LocalStandards(
            release_id=result.local_release_id,
            housing_non_mortgage=result.housing_non_mortgage,
            housing_mortgage_rent=result.housing_mortgage_rent,
            transportation_public_national=result.transportation_public_national,
            transportation_ownership_one_car=result.transportation_ownership_one_car,
            transportation_ownership_two_cars=result.transportation_ownership_two_cars,
            transportation_operating_one_car=result.transportation_operating_one_car,
            transportation_operating_two_cars=result.transportation_operating_two_cars,
        ),
        problems=list(result.problems),
    )


@router.get("/v1/cases/{case_id}/standards", responses=responses(404))
def read_standards(
    case_id: str,
    accessor: Annotated[Accessor, Depends(permitted(CASES, VIEW_ONLY))],
    deps: Deps,
) -> wire.Standards:
    """The published allowances beside Schedule J's health-care and
    transportation lines, for the case's own jurisdiction and household.

    Always 200 with whichever figures resolved and a `problems` list
    explaining the rest — the same progressive-intake shape `/summary` uses,
    because a case with no county on file yet is not an error, it is early.
    A `LookupError` (no UST release effective on this date at all) is the one
    thing this route does NOT catch, for the same reason no other
    regulatory-dated module guesses past one: it becomes the generic 500,
    which is the honest answer to a registry that cannot describe today.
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

    debtors = debtor_store.list_for_case(case.id)
    dependents = entity_store.list_for_case(case.id, DEPENDENT)
    # The float-then-pin rule (docs/reference/effective-dating.md): the
    # case's creation date stands in for the filing date until `filed_at`
    # exists — the same reading `form_projections/shared.py`'s `_as_of` uses.
    as_of = date.fromisoformat(case.created_at[:10])

    result = resolve_standards(
        as_of=as_of,
        debtors=debtors,
        dependents=tuple(entity.body for entity in dependents),
    )
    return standards(result)
