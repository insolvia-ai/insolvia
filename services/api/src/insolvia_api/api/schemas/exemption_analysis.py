"""`GET /v1/cases/{caseId}/exemption-analysis` — the Schedule C workbench.

Money is a two-place string. A figure that is not derivable is `null`, not
absent: the panel labels every box (the standards route's rule), so no field
here takes a default.
"""

from __future__ import annotations

from pydantic import Field

from insolvia_api.api.schemas.base import WireModel


class ElectionOption(WireModel):
    value: str
    scheme_id: str
    name: str


class Election(WireModel):
    stored: str | None
    effective: str | None
    state: str | None
    opted_out: bool | None
    opt_out_citation: str | None
    options: list[ElectionOption]


class EntryAvailability(WireModel):
    """One statute of the elected scheme, and what this case has used of it."""

    entry_id: str
    category: str
    description: str
    citation: str
    unlimited: bool
    limit: str | None
    per_item_amount: str | None
    carryover: str | None
    claimed: str
    available: str | None
    notes: str


class StatutoryLimit(WireModel):
    limit_id: str
    citation: str
    description: str
    amount: str


class Lookbacks(WireModel):
    # to_camel would write `section522O`.
    section_522o: str = Field(serialization_alias="section522o")
    section_522p: str = Field(serialization_alias="section522p")
    section_522q: str = Field(serialization_alias="section522q")
    domicile_period_start: str


class AssetClaim(WireModel):
    exemption_id: str
    statute_citation: str | None
    amount: str | None
    claims_full_fmv: bool | None
    acquired_within_1215_days: bool | None
    claimed: str
    known_statute: bool


class AssetExemptions(WireModel):
    asset_id: str
    description: str | None
    category: str | None
    current_value: str | None
    liens: str
    net_equity: str | None
    claimed: str
    unexempt: str | None
    homestead_cap: str | None
    cap_applied: bool
    claims: list[AssetClaim]
    # Entry id → the most that statute could still cover on this asset.
    suggestions: dict[str, str]


class ExemptionAnalysis(WireModel):
    as_of: str
    as_of_source: str
    election: Election
    entries: list[EntryAvailability]
    limits: list[StatutoryLimit]
    lookbacks: Lookbacks
    assets: list[AssetExemptions]
    warnings: list[str]
    problems: list[str]
