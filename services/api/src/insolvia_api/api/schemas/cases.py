"""`/v1/cases` and a case's assignees.

The case is camelCase on the wire (`insolvia_core.cases.case_json`), and its
request bodies are snake_case (the keys `parse_case_creation` and
`parse_case_update` read) — two conventions, reproduced as they are."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.case_entities import Record


class Case(WireModel):
    id: str
    # Who opened it; the firm directory turns the subject into a name.
    created_by: str
    chapter: int
    district: str
    status: str
    created_at: str
    updated_at: str
    # Every member below is absent until set, never null.
    court: str | None = None
    division: str | None = None
    # Pinned by packet assembly: form series id -> printed revision.
    form_revisions: dict[str, str] | None = None
    constants_set_id: str | None = None
    exemption_set: str | None = None
    filed_at: str | None = None
    meeting_341_at: str | None = None
    case_number: str | None = None
    judge: str | None = None
    trustee: str | None = None
    office_file_number: str | None = None
    archived_at: str | None = None
    archived_by: str | None = None


class Cases(WireModel):
    cases: list[Case]
    # Absent, not null, on the last page.
    next_cursor: str | None = None


class CaseOpening(Record):
    """`POST /v1/cases`. Typed, not ruled: `parse_case_creation` owns the
    rules and the per-field messages (a typed `district` is refused by name
    — send `court` and `division`)."""

    chapter: int | None = None
    court: str | None = None
    division: str | None = None
    # Debtor 1's client, then Debtor 2's when filing jointly.
    client_ids: list[str] | None = None


class CaseUpdate(Record):
    """`PATCH /v1/cases/{case_id}`: only the members sent change, and null
    clears the ones that may be cleared (`parse_case_update`)."""

    chapter: int | None = None
    court: str | None = None
    division: str | None = None
    status: str | None = None
    exemption_set: str | None = None
    filed_at: str | None = None
    meeting_341_at: str | None = None
    case_number: str | None = None
    judge: str | None = None
    trustee: str | None = None
    office_file_number: str | None = None


class Assignee(WireModel):
    subject: str
    assigned_at: str
    assigned_by: str


class Assignees(WireModel):
    # Oldest link first.
    assignees: list[Assignee]
