"""`GET /v1/cases/{caseId}/exemption-analysis` — the Schedule C workbench's
read (issue #346): the statutes this case may claim under, what it has
claimed against each, and what every asset still leaves exposed.

ONE ENDPOINT, NOT `/exemptions`. The issue names `GET /v1/cases/<id>/exemptions`,
but that URL is already the generic collection route for the `exemption`
records themselves (core/case_collections.py registers `exemptions`), and a
static rule there would shadow the listing the panel relies on to add and
remove claims. So the registry table and the arithmetic ride together on
this sibling — the table is meaningless without the case's own claims drawn
against it, and computing both from one read of the records is what keeps
"available under this statute" and "unexempt on this asset" the same
answer.
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.assets import ASSET
from insolvia_core.claims import CLAIM
from insolvia_core.errors import NotFoundError
from insolvia_core.exemption_claims import EXEMPTION
from insolvia_core.firms import INTAKE, VIEW_ONLY
from insolvia_core.petitions import PETITION
from insolvia_core.sofa import SOFA_ENTRY

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute
from insolvia_api.api.schemas import exemption_analysis as wire
from insolvia_api.core.exemption_analysis import (
    AssetClaim,
    AssetExemptions,
    EntryAvailability,
    ExemptionAnalysis,
    ExemptionCase,
    analyse,
    money_text,
)

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["exemptions"])


def _entry(row: EntryAvailability) -> wire.EntryAvailability:
    entry = row.entry
    return wire.EntryAvailability(
        entry_id=entry.entry_id,
        category=entry.category.value,
        description=entry.description,
        citation=entry.citation,
        unlimited=entry.unlimited,
        limit=money_text(row.limit),
        per_item_amount=entry.per_item_amount,
        carryover=money_text(row.carryover),
        claimed=money_text(row.claimed),
        available=money_text(row.available),
        notes=entry.notes,
    )


def _claim(claim: AssetClaim) -> wire.AssetClaim:
    return wire.AssetClaim(
        exemption_id=claim.exemption_id,
        statute_citation=claim.statute_citation,
        amount=money_text(claim.amount),
        claims_full_fmv=claim.claims_full_fmv,
        acquired_within_1215_days=claim.acquired_within_1215_days,
        claimed=money_text(claim.claimed),
        known_statute=claim.known_statute,
    )


def _asset(row: AssetExemptions) -> wire.AssetExemptions:
    return wire.AssetExemptions(
        asset_id=row.asset_id,
        description=row.description,
        category=row.category,
        current_value=money_text(row.current_value),
        liens=money_text(row.liens),
        net_equity=money_text(row.net_equity),
        claimed=money_text(row.claimed),
        unexempt=money_text(row.unexempt),
        homestead_cap=money_text(row.homestead_cap),
        cap_applied=row.cap_applied,
        claims=[_claim(c) for c in row.claims],
        suggestions={
            entry_id: money_text(value) for entry_id, value in row.suggestions
        },
    )


def exemption_analysis(analysis: ExemptionAnalysis) -> wire.ExemptionAnalysis:
    election = analysis.election
    lookbacks = analysis.lookbacks
    return wire.ExemptionAnalysis(
        as_of=analysis.as_of.isoformat(),
        as_of_source=analysis.as_of_source,
        election=wire.Election(
            stored=election.stored,
            effective=election.effective,
            state=election.state,
            opted_out=election.opted_out,
            opt_out_citation=election.opt_out_citation,
            options=[
                wire.ElectionOption(value=o.value, scheme_id=o.scheme_id, name=o.name)
                for o in election.options
            ],
        ),
        entries=[_entry(row) for row in analysis.entries],
        limits=[
            wire.StatutoryLimit(
                limit_id=limit.limit_id,
                citation=limit.citation,
                description=limit.description,
                amount=limit.amount,
            )
            for limit in analysis.limits
        ],
        lookbacks=wire.Lookbacks(
            section_522o=lookbacks.section_522o.isoformat(),
            section_522p=lookbacks.section_522p.isoformat(),
            section_522q=lookbacks.section_522q.isoformat(),
            domicile_period_start=lookbacks.domicile_period_start.isoformat(),
        ),
        assets=[_asset(row) for row in analysis.assets],
        warnings=list(analysis.warnings),
        problems=list(analysis.problems),
    )


@router.get("/v1/cases/{case_id}/exemption-analysis", responses=responses(404))
def read_exemption_analysis(
    case_id: str,
    accessor: Annotated[Accessor, Depends(permitted(INTAKE, VIEW_ONLY))],
    deps: Deps,
) -> wire.ExemptionAnalysis:
    """The exemption figures of one case.

    `VIEW_ONLY` on `INTAKE`, like the liens route: it reveals the assets,
    the claims and the exemption records, which is what the intake
    permission already grants. Always 200 with whichever figures resolved
    and a `problems` list for the rest — a case with no debtor state or no
    election yet is early, not broken (the standards route's shape).
    Reachability is resolved under the caller's accessor and logged either
    way, and an unreachable case answers the undistinguishing 404.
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

    # Only the collections the arithmetic reads — not `read_case_data`,
    # which reads every collection for the gate this route does not run.
    petitions = entity_store.list_for_case(case_id, PETITION)
    inputs = ExemptionCase(
        case=case,
        debtors=debtor_store.list_for_case(case_id),
        petition=petitions[0].body if petitions else None,
        assets=tuple(
            (e.id, e.body) for e in entity_store.list_for_case(case_id, ASSET)
        ),
        claims=tuple(
            (e.id, e.body) for e in entity_store.list_for_case(case_id, CLAIM)
        ),
        exemptions=tuple(
            (e.id, e.body) for e in entity_store.list_for_case(case_id, EXEMPTION)
        ),
        sofa_entries=tuple(
            e.body for e in entity_store.list_for_case(case_id, SOFA_ENTRY)
        ),
    )
    return exemption_analysis(analyse(inputs, today=date.today()))
