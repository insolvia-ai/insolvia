"""Events at case scope and at firm scope.

Snake_case on the wire, like every case-domain body, so these are
`SnakeWireModel`s. Absent values are left out rather than sent as null.
"""

from __future__ import annotations

from pydantic import ConfigDict, StrictBool

from insolvia_api.api.schemas.base import SnakeWireModel


class Event(SnakeWireModel):
    id: str
    title: str
    start: str
    end: str
    all_day: bool
    attendees: list[str]
    # Derived: the one fact the client branches on.
    generated: bool
    dismissed: bool
    created_by: str
    created_at: str
    updated_at: str
    case_id: str | None = None
    description: str | None = None
    location: str | None = None
    rule_id: str | None = None
    rule_citation: str | None = None


class EventList(SnakeWireModel):
    events: list[Event]


class EventDraft(SnakeWireModel):
    """POST and PUT. Typed, not ruled: `core/events.parse_event` owns the
    rules and the per-field messages. `start`/`end` are dates on an all-day
    event and instants otherwise."""

    title: str | None = None
    description: str | None = None
    location: str | None = None
    attendees: list[str] | None = None
    # Strict: lax pydantic would take "yes" for true, which the parser refuses.
    all_day: StrictBool | None = None
    start: str | None = None
    end: str | None = None


class EventDismissal(SnakeWireModel):
    """PATCH: `{"dismissed": bool}` and nothing else. Extra keys are KEPT so
    `core/events.parse_dismissal` can refuse them — a client that meant PUT
    finds out rather than having its edits dropped."""

    model_config = ConfigDict(extra="allow", frozen=True)

    dismissed: StrictBool | None = None
