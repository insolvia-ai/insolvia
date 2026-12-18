"""The case lifecycle's own routes (#355): the lifecycle history (ADR 0027), archive,
delete and copy. Archive and copy answer the case (`schemas/cases.Case`)."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.case_entities import Record


class LifecycleEvent(WireModel):
    """One event in the case's lifecycle (ADR 0027). Which optional fields
    are present follows `kind`: a `status` event carries the move and the
    chapter (on the first `filed` event, the petition chapter); a
    `conversion` carries the two chapters."""

    kind: str
    # The court's date (YYYY-MM-DD); `recorded_at`/`recorded_by` are ours.
    effective_on: str
    recorded_at: str
    recorded_by: str
    provenance: str
    from_status: str | None = None
    to_status: str | None = None
    chapter: int | None = None
    # The filing that moved it, for a move an electronic filing made.
    filing_id: str | None = None
    from_chapter: int | None = None
    to_chapter: int | None = None


class Lifecycle(WireModel):
    # Oldest first.
    events: list[LifecycleEvent]


class CaseArchiving(Record):
    """`PUT /v1/cases/{case_id}/archived`: true archives, false restores."""

    archived: bool | None = None
