"""`/v1/cases/{case_id}/extraction/candidates` (issue #89 / 8.9): the review
queue and the one act that turns a candidate into case data."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class CandidateOrigin(WireModel):
    channel: str
    # The OAuth app client that wrote it — not a firm client (#501).
    app_client_id: str
    subject: str


class ExternalRef(WireModel):
    system: str
    external_id: str
    external_url: str | None = None


class ReviewQuestion(WireModel):
    """The question a client's portal answer answers, as the client read it."""

    id: str
    section_id: str
    section_title: str
    text: str
    filing_role: str


class CandidateClient(WireModel):
    """Who answered, by the name the firm gave at invitation."""

    display_name: str


class Candidate(WireModel):
    """`insolvia_core.candidates.candidate_json`; absent values are left out.
    `question` and `client` are the queue's, on a client's answer only."""

    id: str
    entity_type: str
    status: str
    payload: dict[str, object]
    origin: CandidateOrigin
    created_at: str
    updated_at: str
    document_id: str | None = None
    confidence: float | None = None
    locator: dict[str, object] | None = None
    note: str | None = None
    external_ref: ExternalRef | None = None
    confirmed_by: str | None = None
    confirmed_at: str | None = None
    corrected_payload: dict[str, object] | None = None
    resulting_record_id: str | None = None
    question: ReviewQuestion | None = None
    client: CandidateClient | None = None


class CandidateQueue(WireModel):
    candidates: list[Candidate]


class CandidateReview(WireModel):
    """`accept` (optionally with `correctedPayload`) or `reject`. Typed, not
    ruled: `core.extraction_review.parse_review` owns the rules."""

    action: str | None = None
    corrected_payload: dict[str, object] | None = None


class ReviewOutcome(WireModel):
    candidate: Candidate
    # The written record on an accept, as its own route reads it: a case
    # entity, or the debtor a client's answer was merged into.
    record: dict[str, object] | None = None
