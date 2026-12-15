"""Case tasks (issue #356 / 14.4): list, add, edit, complete, reassign and
remove, per case — plus `GET /v1/me/tasks`, the ones assigned to the caller
across every case in their firm they can reach.

`GET /v1/me/tasks` DOES NOT ADD A NEW STORE METHOD to walk. It resolves the
caller's reachable cases through `CaseStore.list_for_accessor` — the SAME
listing `GET /v1/cases` uses, which already applies `core/access.may_see_case`
— and reads each one's tasks. That is deliberate, not a shortcut: a
`TaskStore` method that scanned by assignee across the whole table would have
to re-derive case reachability itself (a firm boundary, `sees_every_case`,
per-case linkage) or risk handing back a task from a case the caller cannot
open. Walking cases already proven reachable means there is nothing left to
re-derive — see TaskStore's own docstring in core/ports.py.
"""

from __future__ import annotations

import logging
from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.cases import MAX_LIST_LIMIT, Case
from insolvia_core.errors import FieldValidationError, NotFoundError, ValidationError
from insolvia_core.firms import ADD_EDIT, TASKS, VIEW_ONLY
from insolvia_core.ports import AccessLog, CaseStore, FirmStore, TaskStore
from insolvia_core.tasks import (
    UNSET,
    Task,
    apply_task_changes,
    create_task,
    is_overdue,
    parse_task_creation,
    parse_task_update,
)

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import tasks as wire

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["tasks"])

# A task is a handful of short fields — see core/tasks.py's MAX_SUBJECT and
# MAX_DESCRIPTION — so 16 KiB is generous headroom over anything genuine and
# still cheap to reject before JSON parsing.
MAX_REQUEST_BYTES = 16 * 1024

Viewer = Annotated[Accessor, Depends(permitted(TASKS, VIEW_ONLY))]
Editor = Annotated[Accessor, Depends(permitted(TASKS, ADD_EDIT))]
# A parameter after the accessor, never `dependencies=[...]`: FastAPI runs a
# route's own dependencies first, and the cap would answer before the 401/403.
Capped = Annotated[None, Depends(max_body(MAX_REQUEST_BYTES))]


def _stores(deps: ApiDependencies) -> tuple[CaseStore, TaskStore, FirmStore, AccessLog]:
    if (
        deps.case_store is None
        or deps.task_store is None
        or deps.firm_store is None
        or deps.access_log is None
    ):
        raise RuntimeError(
            "case store, task store, firm store and access log are not composed"
        )
    return deps.case_store, deps.task_store, deps.firm_store, deps.access_log


def task(task: Task, *, today: date) -> wire.Task:
    """The API representation. Absent optional values are left out.
    `overdue` is the one field that is not a column on `Task` — see
    `is_overdue`; `today` is computed once per response so every task in it
    agrees on what "today" means."""
    model = wire.Task(
        id=task.id,
        case_id=task.case_id,
        subject=task.subject,
        done=task.done,
        overdue=is_overdue(task, today=today),
        created_at=task.created_at,
        updated_at=task.updated_at,
        created_by=task.created_by,
    )
    optional = {
        "description": task.description,
        "due_date": task.due_date,
        "assignee_subject": task.assignee_subject,
        "form_series": task.form_series,
        "completed_at": task.completed_at,
    }
    return model.model_copy(update={k: v for k, v in optional.items() if v is not None})


def _today() -> date:
    return datetime.now(UTC).date()


def _reachable_case_or_404(
    deps: ApiDependencies, accessor: Accessor, case_id: str, action: str
) -> Case:
    """Resolve the case first, and record the attempt either way — the exact
    pattern api/routes/case_entities.py's `_reachable_case_or_404` states, and
    the reason it is repeated here rather than imported: sharing a helper
    across two route modules would couple this module's access logging to
    case_entities' collection-agnostic one."""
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
    return case


def _validate_assignee(
    firm_store: FirmStore, accessor: Accessor, subject: str | None
) -> None:
    """THE SUBJECT MUST BE SOMEBODY ACTIVE IN THE CALLER'S FIRM, checked here
    against the firm store — the same rule api/routes/cases.py's
    `assign_case_route` states for linking a colleague to a case, applied to
    assigning one a task. A 400 rather than that route's 404: here the subject
    is a request BODY field, not a path segment naming another resource, so
    the anti-oracle argument for hiding it behind a 404 does not apply — the
    caller already knows their own firm's roster.
    """
    if subject is None:
        return
    colleague = firm_store.get_user(accessor.firm_id, subject)
    if colleague is None or colleague.status != "active":
        raise FieldValidationError(
            {"assigneeSubject": "Must be an active user of your firm."}
        )


@router.post(
    "/v1/cases/{case_id}/tasks",
    status_code=201,
    responses=responses(404),
)
def create_case_task(
    case_id: str, accessor: Editor, _cap: Capped, body: wire.TaskCreation, deps: Deps
) -> wire.Task:
    """Add one task to a case. The server mints the id and returns the stored
    record."""
    _, task_store, firm_store, _ = _stores(deps)

    # Body BEFORE ownership, the same deliberate inversion case_entities.py's
    # create route states: a 400 says "your JSON is wrong", not "that case
    # exists".
    draft = parse_task_creation(body.model_dump(by_alias=True, exclude_unset=True))
    _reachable_case_or_404(deps, accessor, case_id, "case.update")
    _validate_assignee(firm_store, accessor, draft.assignee_subject)

    created = create_task(draft, case_id=case_id, created_by=accessor.subject)
    task_store.create(created)
    logger.info("task created", extra={"case_id": case_id, "id": created.id})
    return task(created, today=_today())


@router.get("/v1/cases/{case_id}/tasks", responses=responses(404))
def list_case_tasks(case_id: str, accessor: Viewer, deps: Deps) -> wire.TaskList:
    """Every task of one case, in the order they were added."""
    _, task_store, _, _ = _stores(deps)
    _reachable_case_or_404(deps, accessor, case_id, "case.read")
    today = _today()
    return wire.TaskList(
        tasks=[task(t, today=today) for t in task_store.list_for_case(case_id)]
    )


@router.get("/v1/cases/{case_id}/tasks/{task_id}", responses=responses(404))
def read_case_task(
    case_id: str, task_id: str, accessor: Viewer, deps: Deps
) -> wire.Task:
    _, task_store, _, _ = _stores(deps)
    _reachable_case_or_404(deps, accessor, case_id, "case.read")
    stored = task_store.get(case_id, task_id)
    if stored is None:
        raise NotFoundError("task not found")
    return task(stored, today=_today())


@router.patch(
    "/v1/cases/{case_id}/tasks/{task_id}",
    responses=responses(404),
)
def update_case_task(
    case_id: str,
    task_id: str,
    accessor: Editor,
    _cap: Capped,
    body: wire.TaskUpdate,
    deps: Deps,
) -> wire.Task:
    """Edit, reassign, complete or reopen a task — one PATCH body for all
    four, since a case-overview row does them as one edit. See
    core/tasks.TaskChanges and `apply_task_changes` for how `done` and
    `completedAt` move together.
    """
    _, task_store, firm_store, _ = _stores(deps)

    changes = parse_task_update(body.model_dump(by_alias=True, exclude_unset=True))
    _reachable_case_or_404(deps, accessor, case_id, "case.update")

    stored = task_store.get(case_id, task_id)
    if stored is None:
        raise NotFoundError("task not found")

    new_assignee = changes.assignee_subject
    if new_assignee is not UNSET and new_assignee is not None:
        assert isinstance(new_assignee, str)  # narrowed by the UNSET/None checks above
        _validate_assignee(firm_store, accessor, new_assignee)

    updated = apply_task_changes(stored, changes)
    written = task_store.update(updated)
    if written is None:
        # Deleted while this request was in flight — the same 404 a foreign
        # id gets, rather than resurrecting the record.
        raise NotFoundError("task not found")
    logger.info("task updated", extra={"case_id": case_id, "id": task_id})
    return task(written, today=_today())


@router.delete(
    "/v1/cases/{case_id}/tasks/{task_id}", status_code=204, responses=responses(404)
)
def delete_case_task(case_id: str, task_id: str, accessor: Editor, deps: Deps) -> None:
    _, task_store, _, _ = _stores(deps)
    _reachable_case_or_404(deps, accessor, case_id, "case.update")
    if not task_store.delete(case_id, task_id):
        raise NotFoundError("task not found")
    logger.info("task deleted", extra={"case_id": case_id, "id": task_id})


@router.get("/v1/me/tasks", responses=responses(400))
def list_my_tasks(
    accessor: Viewer, deps: Deps, scope: str | None = None
) -> wire.TaskList:
    """Every open-or-not task across every case in the caller's firm they
    can reach — the module docstring explains why this walks
    `CaseStore.list_for_accessor` rather than a cross-case store query.

    `?scope=mine` (the default) keeps only tasks assigned to the caller —
    the worklist `GET /my-tasks` and the dashboard's "assigned to me" view
    read. `?scope=firm` drops that filter and returns every task on every
    reachable case — the dashboard's firm-wide toggle (issue 14.7 / #359).
    Neither value widens WHICH CASES are read: `scope=firm` is not
    `access_all_cases` by another name, it is the same reachable-case walk
    with one fewer filter applied afterwards, so a linked-only user's
    "firm-wide" view is still bounded by ADR 0009, exactly as `scope=mine`
    is.

    Sorted by due date (soonest first, undated tasks last), tie-broken by
    creation order — a worklist reads soonest-due-first; a plain per-case
    list (`GET /v1/cases/<id>/tasks`) stays creation-order because that is the
    order a schedule was built in, a different question from what to do next.
    """
    case_store, task_store, _, _ = _stores(deps)

    scope = scope or "mine"
    if scope not in ("mine", "firm"):
        raise ValidationError("scope must be 'mine' or 'firm'")

    reachable_case_ids: list[str] = []
    cursor: str | None = None
    while True:
        page = case_store.list_for_accessor(
            accessor, limit=MAX_LIST_LIMIT, cursor=cursor
        )
        reachable_case_ids.extend(case.id for case in page.cases)
        cursor = page.next_cursor
        if cursor is None:
            break

    today = _today()
    tasks = [
        t
        for case_id in reachable_case_ids
        for t in task_store.list_for_case(case_id)
        if scope == "firm" or t.assignee_subject == accessor.subject
    ]
    tasks.sort(key=lambda t: (t.due_date is None, t.due_date or "", t.created_at, t.id))
    return wire.TaskList(tasks=[task(t, today=today) for t in tasks])
