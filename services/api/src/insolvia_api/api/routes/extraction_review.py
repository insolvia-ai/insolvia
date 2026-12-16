"""The extraction review endpoints (issue #89 / 8.9): the per-case candidate
queue, and the one confirmation act that turns a candidate into case data.

WHO MAY CONFIRM IS A PERMISSION, NOT AN ASSUMPTION — the issue's own words.
The feature is `extraction_review`, which has sat in the permission list
defaulting to `hidden` since before this code existed (ADR 0009's
list-before-build rule), so it arrives invisible and a firm turns it on:

    hidden     → 403 on every route here (`permitted` resolves it)
    view_only  → the queue is readable; every review POST is 403
    add_edit   → the queue is readable and reviewable

The case lookup is still the FIRST gate on every path, exactly as for every
other case child — the permission decides what you may do with a queue you
can already reach, never which firm's queue you reach.

The write path is core/extraction_review.py's; this module is orchestration:
resolve, gate, CAS the candidate, write the record. See that module for why
the candidate is resolved BEFORE the entity is written (the two-reviewers
race) and for the provenance the acceptance mints.
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.candidates import PENDING, Candidate, candidate_json
from insolvia_core.case_entities import create_entity, entity_json
from insolvia_core.debtors import debtor_json, replace_debtor
from insolvia_core.errors import ConflictError, NotFoundError
from insolvia_core.expenses import HOUSEHOLD
from insolvia_core.firms import ADD_EDIT, EXTRACTION_REVIEW, VIEW_ONLY
from insolvia_core.portal_access import client_display_name
from insolvia_core.ports import (
    AccessLog,
    CandidateStore,
    CaseEntityStore,
    CaseStore,
    DebtorStore,
)
from insolvia_core.questions import answer_ref, review_question_json

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import extraction_review as wire
from insolvia_api.core.extraction_review import (
    CLIENT_LINKS,
    accept,
    answer_filing_role,
    build_accepted_debtor,
    build_accepted_draft,
    fill_client_links,
    is_debtor_answer,
    parse_review,
    parse_status_filter,
    reject,
    resolve_candidate_references,
    review_moment,
    reviewable_kind,
)

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["extraction-review"])

Viewer = Annotated[Accessor, Depends(permitted(EXTRACTION_REVIEW, VIEW_ONLY))]
Reviewer = Annotated[Accessor, Depends(permitted(EXTRACTION_REVIEW, ADD_EDIT))]

# The corrected payload is an entity body — the entity routes' own ceiling.
MAX_REQUEST_BYTES = 256 * 1024


def _stores(
    deps: ApiDependencies,
) -> tuple[CaseStore, CandidateStore, CaseEntityStore, AccessLog]:
    if (
        deps.case_store is None
        or deps.candidate_store is None
        or deps.case_entity_store is None
        or deps.access_log is None
    ):
        raise RuntimeError(
            "the case, candidate and entity stores and access log are not composed"
        )
    return (
        deps.case_store,
        deps.candidate_store,
        deps.case_entity_store,
        deps.access_log,
    )


def _reachable_case_or_404(
    deps: ApiDependencies, accessor: Accessor, case_id: str, action: str
) -> None:
    """Resolve the case first and record the attempt — the entity routes'
    rule verbatim, because a candidate holds the same case-shaped values its
    target record would."""
    case_store, _, _, access_log = _stores(deps)
    case = case_store.get(case_id, accessor=accessor)
    access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action=action,
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        raise NotFoundError("case not found")


def _client_names(deps: ApiDependencies, case_id: str, firm_id: str) -> dict[str, str]:
    """subject → the CLIENT RECORD's current name, for each debtor client on
    the case whose portal login answered (revoked logins too: an answer
    outlives its author's access). From the record, never a token — ADR 0023
    § Writes: a client cannot rename themselves in the review queue."""
    if (
        deps.portal_access_store is None
        or deps.debtor_store is None
        or deps.firm_store is None
    ):
        return {}
    names: dict[str, str] = {}
    for debtor in deps.debtor_store.list_for_case(case_id):
        if debtor.client_id is None:
            continue
        access = deps.portal_access_store.get(firm_id, debtor.client_id)
        record = deps.firm_store.get_client(firm_id, debtor.client_id)
        if access is not None and record is not None:
            names[access.subject] = client_display_name(record)
    return names


def _queue_row(candidate: Candidate, names: Mapping[str, str]) -> wire.Candidate:
    """One queue row: the candidate, and — for a client's portal answer —
    the question it answers (section, text, the debtor it is for) and who
    the firm says gave it. ADR 0023 § Writes: "From the client", the
    display name from the client record, and the section and question answered."""
    row = _candidate(candidate)
    ref = answer_ref(candidate)
    if ref is None:
        return row
    question = wire.ReviewQuestion.model_validate(review_question_json(ref))
    name = names.get(candidate.origin.subject)
    if name is None:
        return row.model_copy(update={"question": question})
    client = wire.CandidateClient(display_name=name)
    return row.model_copy(update={"question": question, "client": client})


def _candidate(candidate: Candidate) -> wire.Candidate:
    return wire.Candidate.model_validate(candidate_json(candidate))


@router.get("/v1/cases/{case_id}/extraction/candidates", responses=responses(404))
def list_candidates_route(
    case_id: str, accessor: Viewer, deps: Deps, status: str | None = None
) -> wire.CandidateQueue:
    """The case's review queue, creation order, both streams — extraction's
    and the MCP surface's — distinguishable only by the origin each row
    displays. `?status=` narrows (the review screen reads `pending`);
    unfiltered is the full history, corrections and rejections included,
    because they are the quality feedback loop and are retained on purpose.
    """
    _, candidate_store, _, _ = _stores(deps)
    wanted = parse_status_filter(status)
    _reachable_case_or_404(deps, accessor, case_id, "extraction.read")
    listed = [
        candidate
        for candidate in candidate_store.list_for_case(case_id)
        if wanted is None or candidate.status == wanted
    ]
    names = (
        _client_names(deps, case_id, accessor.firm_id)
        if any(candidate.origin.channel == "client" for candidate in listed)
        else {}
    )
    return wire.CandidateQueue(
        candidates=[_queue_row(candidate, names) for candidate in listed]
    )


@router.post(
    "/v1/cases/{case_id}/extraction/candidates/{candidate_id}/review",
    dependencies=[Depends(max_body(MAX_REQUEST_BYTES))],
    responses=responses(404, 409),
)
def review_candidate_route(
    case_id: str,
    candidate_id: str,
    body: wire.CandidateReview,
    accessor: Reviewer,
    deps: Deps,
) -> wire.ReviewOutcome:
    """Accept (optionally corrected) or reject ONE pending candidate.

    Acceptance writes the case record through the same parse as every
    staff-typed write, with the provenance core/extraction_review.py mints —
    which is what makes this the only door from the queue into the case, and
    a door the store itself checks. An already-reviewed candidate answers
    409: the row exists, the caller may see it, and its state refuses — a
    second reviewer must learn they lost, not overwrite the outcome.
    """
    _, candidate_store, entity_store, _ = _stores(deps)

    decision = parse_review(body.model_dump(by_alias=True, exclude_unset=True))
    _reachable_case_or_404(deps, accessor, case_id, "extraction.review")

    candidate = candidate_store.get(case_id, candidate_id)
    if candidate is None:
        raise NotFoundError("candidate not found")
    if candidate.status != PENDING:
        raise ConflictError(
            f"candidate has already been reviewed (status: {candidate.status})"
        )
    moment = review_moment()

    if decision.action == "reject":
        rejected = reject(candidate, confirmed_by=accessor.subject, confirmed_at=moment)
        if candidate_store.update(rejected, expected_status=PENDING) is None:
            raise ConflictError("candidate was reviewed by someone else")
        _log_reviewed(rejected.case_id, rejected.id, "rejected")
        return wire.ReviewOutcome(candidate=_candidate(rejected))

    if is_debtor_answer(candidate):
        return _accept_debtor_answer(
            deps, accessor, candidate, decision.corrected_payload, moment
        )

    # Accept. Kind first (an unreviewable type is a 400 before any write),
    # then references, then the draft with its minted provenance.
    kind = reviewable_kind(candidate)
    siblings = {
        sibling.id: sibling
        for sibling in candidate_store.list_for_case(case_id)
        if sibling.id != candidate.id
    }
    payload = resolve_candidate_references(
        candidate.entity_type,
        decision.corrected_payload
        if decision.corrected_payload is not None
        else candidate.payload,
        siblings=siblings,
    )
    payload = _with_client_links(deps, candidate, payload)
    draft = build_accepted_draft(
        candidate, payload, confirmed_by=accessor.subject, confirmed_at=moment
    )
    entity = create_entity(kind, draft, case_id=case_id)

    # CAS the candidate BEFORE the record exists: the loser of a review race
    # must conflict here, with nothing written — see the core module.
    reviewed = accept(
        candidate,
        corrected_payload=decision.corrected_payload,
        resulting_record_id=entity.id,
        confirmed_by=accessor.subject,
        confirmed_at=moment,
    )
    if candidate_store.update(reviewed, expected_status=PENDING) is None:
        raise ConflictError("candidate was reviewed by someone else")
    entity_store.create(entity)

    _log_reviewed(case_id, candidate.id, reviewed.status)
    return wire.ReviewOutcome(
        candidate=_candidate(reviewed), record=entity_json(entity)
    )


def _debtor_store(deps: ApiDependencies) -> DebtorStore:
    store = deps.debtor_store
    if store is None:
        raise RuntimeError("the debtor store is not composed")
    return store


def _with_client_links(
    deps: ApiDependencies, candidate: Candidate, payload: Mapping[str, object]
) -> Mapping[str, object]:
    """A client record answer's link, from the case: the answering debtor's
    record for an employment, the main household for an expense
    (`core.extraction_review.CLIENT_LINKS`). Read here, on the STAFF side,
    because the portal never reads case records and so knows no ids."""
    field = CLIENT_LINKS.get(candidate.entity_type)
    if candidate.origin.channel != "client" or field is None:
        return payload
    debtor_id: str | None = None
    household_id: str | None = None
    if field == "debtor_id":
        debtor = _debtor_store(deps).get(
            candidate.case_id, filing_role=answer_filing_role(candidate)
        )
        debtor_id = debtor.id if debtor is not None else None
    else:
        _, _, entity_store, _ = _stores(deps)
        household_id = next(
            (
                household.id
                for household in entity_store.list_for_case(
                    candidate.case_id, HOUSEHOLD
                )
                if household.body.which_household == "main"
            ),
            None,
        )
    return fill_client_links(
        candidate, payload, debtor_id=debtor_id, household_id=household_id
    )


def _accept_debtor_answer(
    deps: ApiDependencies,
    accessor: Accessor,
    candidate: Candidate,
    corrected_payload: Mapping[str, object] | None,
    moment: str,
) -> wire.ReviewOutcome:
    """Accept a client's answer about a debtor's own fields by MERGING it
    into that debtor's record (core.extraction_review.build_accepted_debtor)
    — the debtor is keyed by filing role and already exists from the moment
    the case was opened (ADR 0022), so an answer is a change to it, never a
    new record. Debtor 2 that has not been linked yet is a 409 naming the
    fix, exactly as the debtor PUT refuses to mint one.

    The candidate is CAS'd before the debtor is written, the route's rule
    for the two-reviewers race. Two different answers accepted at the same
    moment are last-write-wins on the debtor row, the same as two staff
    saves of the questionnaire."""
    _, candidate_store, _, _ = _stores(deps)
    debtor_store = _debtor_store(deps)
    role = answer_filing_role(candidate)
    stored = debtor_store.get(candidate.case_id, filing_role=role)
    if stored is None:
        raise ConflictError(
            "link a client to this debtor before accepting answers about them"
        )
    draft = build_accepted_debtor(
        candidate,
        corrected_payload if corrected_payload is not None else candidate.payload,
        stored=stored,
        confirmed_by=accessor.subject,
        confirmed_at=moment,
    )
    debtor = replace_debtor(stored, draft, tax_id=stored.tax_id)
    reviewed = accept(
        candidate,
        corrected_payload=corrected_payload,
        resulting_record_id=debtor.id,
        confirmed_by=accessor.subject,
        confirmed_at=moment,
    )
    if candidate_store.update(reviewed, expected_status=PENDING) is None:
        raise ConflictError("candidate was reviewed by someone else")
    debtor_store.put(debtor)
    _log_reviewed(candidate.case_id, candidate.id, reviewed.status)
    return wire.ReviewOutcome(
        candidate=_candidate(reviewed), record=debtor_json(debtor)
    )


def _log_reviewed(case_id: str, candidate_id: str, outcome: str) -> None:
    # GLBA: ids and the outcome word — never a payload, never a field count.
    logger.info(
        "candidate reviewed",
        extra={"case_id": case_id, "candidate_id": candidate_id, "outcome": outcome},
    )
