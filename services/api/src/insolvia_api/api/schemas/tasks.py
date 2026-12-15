"""Case tasks: `/v1/cases/{caseId}/tasks` and `GET /v1/me/tasks`.

A task's optional values are left out when unset, as every progressive
record here sends them; `overdue` is derived, not stored.
"""

from __future__ import annotations

from pydantic import StrictBool

from insolvia_api.api.schemas.base import WireModel


class Task(WireModel):
    id: str
    case_id: str
    subject: str
    done: bool
    overdue: bool
    created_at: str
    updated_at: str
    created_by: str
    description: str | None = None
    due_date: str | None = None
    assignee_subject: str | None = None
    form_series: str | None = None
    completed_at: str | None = None


class TaskList(WireModel):
    tasks: list[Task]


class TaskCreation(WireModel):
    """Typed, not ruled: `insolvia_core.tasks.parse_task_creation` owns the
    rules and the per-field messages."""

    subject: str | None = None
    description: str | None = None
    due_date: str | None = None
    assignee_subject: str | None = None
    form_series: str | None = None


class TaskUpdate(WireModel):
    """Only the keys sent change; `null` clears an optional one
    (`insolvia_core.tasks.parse_task_update`)."""

    subject: str | None = None
    description: str | None = None
    due_date: str | None = None
    assignee_subject: str | None = None
    form_series: str | None = None
    # Strict: lax pydantic would take "yes" for true, which the parser refuses.
    done: StrictBool | None = None
