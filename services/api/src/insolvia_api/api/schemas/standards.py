"""`GET /v1/cases/{caseId}/standards` — the IRS National and Local Standards
for a case's jurisdiction and household.

Money as strings, `null` where a figure could not resolve — never absent:
the client needs to know WHICH figure is missing to label its box.
"""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class NationalStandards(WireModel):
    release_id: str | None
    allowance: str | None
    oop_healthcare_under_65: str | None
    oop_healthcare_65_and_older: str | None


class LocalStandards(WireModel):
    release_id: str | None
    housing_non_mortgage: str | None
    housing_mortgage_rent: str | None
    transportation_public_national: str | None
    transportation_ownership_one_car: str | None
    transportation_ownership_two_cars: str | None
    transportation_operating_one_car: str | None
    transportation_operating_two_cars: str | None


class Standards(WireModel):
    as_of: str
    state: str | None
    county: str | None
    household_size: int | None
    jurisdiction_source: str | None
    national_standards: NationalStandards
    local_standards: LocalStandards
    problems: list[str]
