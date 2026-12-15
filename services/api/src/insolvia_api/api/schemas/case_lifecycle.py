"""The case lifecycle's own routes (#355): the status history, archive,
delete and copy. Archive and copy answer the case (`schemas/cases.Case`)."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.case_entities import Record


class StatusChange(WireModel):
    changed_at: str
    changed_by: str
    from_status: str
    to_status: str
    # The filing that moved it, for a move the filing worker made.
    filing_id: str | None = None


class StatusHistory(WireModel):
    # Oldest first.
    history: list[StatusChange]


class CaseArchiving(Record):
    """`PUT /v1/cases/{case_id}/archived`: true archives, false restores."""

    archived: bool | None = None
