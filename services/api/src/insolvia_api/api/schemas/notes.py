"""`/v1/cases/{case_id}/notes` (issue 14.5 / #357). Snake_case and pruned,
like the generic collections' records (`schemas/case_entities.py`), and with
no provenance (`insolvia_core.notes` says why)."""

from __future__ import annotations

from insolvia_api.api.schemas.case_entities import Record


class Note(Record):
    id: str
    case_id: str
    created_at: str
    updated_at: str
    text: str | None = None
    # A form series id ("form/b106g"), or absent for a case-level note.
    form_series: str | None = None
    # Stamped by the server at write, never read from a body.
    author_subject: str | None = None
    author_name: str | None = None


class Notes(Record):
    # Newest first.
    notes: list[Note]


class NoteDraft(Record):
    """Typed, not ruled: `NOTE.parse_body` owns the rules and the messages."""

    text: str | None = None
    form_series: str | None = None
