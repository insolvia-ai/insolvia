"""Events at case scope and at firm scope, and the deadline engine's hook
(issue 14.6 / #358).

    /v1/cases/<case_id>/events[/<event_id>]     a case's events
    /v1/firm/events[/<event_id>]                the firm's own (case-less) events

Both surfaces are gated by the `events` feature — `view_only` reads,
`add_edit` writes — and a case event goes through the case lookup that is
the only authorisation there is, exactly as every case child route does. A
firm event is scoped to the caller's resolved firm; there is no firm id in
any URL, for routes/firm.py's reason.

Two verbs beyond the usual four: PATCH takes `{"dismissed": bool}` and is
the ONE edit a generated deadline admits; PUT on a generated event is a
400, because its dates are the rule's and moving one by hand would put a
date on the calendar that the law does not support. Change the case's
anchors instead and the engine regenerates.

`regenerate_deadlines` is that engine's hook, called by the case PATCH
route whenever a change touches an anchor. It lives here rather than in
routes/cases.py so that module's diff stays a call, and it is deliberately
idempotent: regenerating against unchanged anchors writes nothing.
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.cases import Case
from insolvia_core.errors import NotFoundError, ValidationError
from insolvia_core.firms import ADD_EDIT, EVENTS, VIEW_ONLY
from insolvia_core.ports import AccessLog, CaseStore, FirmStore

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import events as wire
from insolvia_api.core import deadline_rules, legal_holidays
from insolvia_api.core.deadlines import GeneratedDeadline, generate, reconcile
from insolvia_api.core.events import (
    Event,
    EventDraft,
    EventScope,
    create_event,
    parse_dismissal,
    parse_event,
    replace_event,
    set_dismissed,
)
from insolvia_api.core.ports import EventStore

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["events"])

# A title, a description box, a location and a list of subjects.
MAX_REQUEST_BYTES = 32 * 1024

Viewer = Annotated[Accessor, Depends(permitted(EVENTS, VIEW_ONLY))]
Editor = Annotated[Accessor, Depends(permitted(EVENTS, ADD_EDIT))]
# A parameter after the accessor, never `dependencies=[...]`: FastAPI runs a
# route's own dependencies first, and the cap would answer before the 401/403.
Capped = Annotated[None, Depends(max_body(MAX_REQUEST_BYTES))]


def _event_store(deps: ApiDependencies) -> EventStore:
    if deps.event_store is None:
        raise RuntimeError("event store is not composed")
    return deps.event_store


def _case_stores(deps: ApiDependencies) -> tuple[CaseStore, AccessLog]:
    if deps.case_store is None or deps.access_log is None:
        raise RuntimeError("case store and access log are not composed")
    return deps.case_store, deps.access_log


def _firm_store(deps: ApiDependencies) -> FirmStore:
    if deps.firm_store is None:
        raise RuntimeError("firm store is not composed")
    return deps.firm_store


def event(event: Event) -> wire.Event:
    """The API representation; absent values left out rather than null."""
    model = wire.Event(
        id=event.id,
        title=event.title,
        start=event.start,
        end=event.end,
        all_day=event.all_day,
        attendees=list(event.attendees),
        generated=event.generated,
        dismissed=event.dismissed,
        created_by=event.created_by,
        created_at=event.created_at,
        updated_at=event.updated_at,
    )
    optional = {
        "case_id": event.case_id,
        "description": event.description,
        "location": event.location,
        "rule_id": event.rule_id,
        "rule_citation": event.rule_citation,
    }
    return model.model_copy(update={k: v for k, v in optional.items() if v is not None})


def _draft(body: wire.EventDraft) -> EventDraft:
    return parse_event(body.model_dump(exclude_unset=True))


def _reachable_case_or_404(
    deps: ApiDependencies, accessor: Accessor, case_id: str, action: str
) -> Case:
    """The case, if this accessor may see it — recorded either way, like
    every case child route. 404 for another firm's, an unlinked one, and a
    missing one alike (core/errors.py's anti-oracle rule)."""
    case_store, access_log = _case_stores(deps)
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


def _check_attendees(
    deps: ApiDependencies, accessor: Accessor, draft: EventDraft
) -> None:
    """Every attendee must be somebody in the caller's firm. A 400 keyed on
    the attendee, not a 404: the subject came from the firm directory the
    caller can already read, so there is nothing to hide, and the client
    needs to know which entry to drop."""
    if not draft.attendees:
        return
    members = {u.subject for u in _firm_store(deps).list_users(accessor.firm_id)}
    for index, subject in enumerate(draft.attendees):
        if subject not in members:
            raise ValidationError(f"attendees[{index}] is not a member of your firm")


def _event_or_404(deps: ApiDependencies, scope: EventScope, event_id: str) -> Event:
    found = _event_store(deps).get(scope, event_id)
    if found is None:
        raise NotFoundError("event not found")
    return found


def _log(message: str, event: Event) -> None:
    # GLBA: ids only — never a title, a location, or who is attending.
    logger.info(message, extra={"case_id": event.case_id, "id": event.id})


# ── The deadline engine's hook ──────────────────────────────────


def regenerate_deadlines(deps: ApiDependencies, case: Case, *, actor: str) -> int:
    """Make the case's generated events agree with its anchors and chapter.

    Returns how many writes it made. Pure over the stores: reads the case's
    events, diffs against `generate`, writes the difference. A case with no
    filed date ends up with no generated events — including after a filed
    date is cleared, which is the "regenerate when the anchors change" rule
    working in reverse.
    """
    store = _event_store(deps)
    case_store, _ = _case_stores(deps)
    scope = EventScope(case.firm_id, case.id)
    existing = store.list_for_scope(scope)
    generated: tuple[GeneratedDeadline, ...] = ()
    if case.filed_at is not None:
        filed = date.fromisoformat(case.filed_at)
        generated = generate(
            case, deadline_rules.resolve(filed), legal_holidays.resolve(filed)
        )
    attendees = tuple(a.subject for a in case_store.assignees(case.id))
    plan = reconcile(case, generated, existing, attendees=attendees, actor=actor)
    for created in plan.create:
        store.create(created)
    for replaced in plan.put:
        store.put(replaced)
    for removed in plan.delete:
        store.delete(scope, removed.id)
    written = len(plan.create) + len(plan.put) + len(plan.delete)
    if written:
        logger.info(
            "case deadlines regenerated", extra={"case_id": case.id, "writes": written}
        )
    return written


# ── Case scope ──────────────────────────────────────────────────


@router.get("/v1/cases/{case_id}/events", responses=responses(404))
def list_case_events(case_id: str, accessor: Viewer, deps: Deps) -> wire.EventList:
    """A case's events — hand-made and generated, dismissed included (the
    overview shows a dismissed deadline struck through rather than gone,
    so a dismissal can be undone), in start order."""
    case = _reachable_case_or_404(deps, accessor, case_id, "case.read")
    events = _event_store(deps).list_for_scope(EventScope(case.firm_id, case.id))
    return wire.EventList(events=[event(e) for e in events])


@router.post("/v1/cases/{case_id}/events", status_code=201, responses=responses(404))
def create_case_event(
    case_id: str, accessor: Editor, _cap: Capped, body: wire.EventDraft, deps: Deps
) -> wire.Event:
    draft = _draft(body)
    case = _reachable_case_or_404(deps, accessor, case_id, "case.update")
    _check_attendees(deps, accessor, draft)
    created = create_event(
        draft, scope=EventScope(case.firm_id, case.id), created_by=accessor.subject
    )
    _event_store(deps).create(created)
    _log("case event created", created)
    return event(created)


@router.get("/v1/cases/{case_id}/events/{event_id}", responses=responses(404))
def read_case_event(
    case_id: str, event_id: str, accessor: Viewer, deps: Deps
) -> wire.Event:
    case = _reachable_case_or_404(deps, accessor, case_id, "case.read")
    return event(_event_or_404(deps, EventScope(case.firm_id, case.id), event_id))


@router.put("/v1/cases/{case_id}/events/{event_id}", responses=responses(404))
def replace_case_event(
    case_id: str,
    event_id: str,
    accessor: Editor,
    _cap: Capped,
    body: wire.EventDraft,
    deps: Deps,
) -> wire.Event:
    """Replace a hand-made event whole. A generated one answers 400 — see
    the module docstring."""
    draft = _draft(body)
    case = _reachable_case_or_404(deps, accessor, case_id, "case.update")
    _check_attendees(deps, accessor, draft)
    scope = EventScope(case.firm_id, case.id)
    updated = replace_event(_event_or_404(deps, scope, event_id), draft)
    if not _event_store(deps).put(updated):
        raise NotFoundError("event not found")
    _log("case event updated", updated)
    return event(updated)


@router.patch("/v1/cases/{case_id}/events/{event_id}", responses=responses(404))
def dismiss_case_event(
    case_id: str,
    event_id: str,
    accessor: Editor,
    _cap: Capped,
    body: wire.EventDismissal,
    deps: Deps,
) -> wire.Event:
    """`{"dismissed": true|false}` — the one edit a generated deadline
    admits, and allowed on a hand-made event too so the client has one
    control for both."""
    dismissed = parse_dismissal(body.model_dump(exclude_unset=True))
    case = _reachable_case_or_404(deps, accessor, case_id, "case.update")
    scope = EventScope(case.firm_id, case.id)
    updated = set_dismissed(_event_or_404(deps, scope, event_id), dismissed)
    if not _event_store(deps).put(updated):
        raise NotFoundError("event not found")
    _log("case event dismissal changed", updated)
    return event(updated)


@router.delete(
    "/v1/cases/{case_id}/events/{event_id}",
    status_code=204,
    responses=responses(404),
)
def delete_case_event(
    case_id: str, event_id: str, accessor: Editor, deps: Deps
) -> None:
    """Remove a hand-made event. A generated one is refused: the engine
    would only write it back on the next regeneration — dismiss it."""
    case = _reachable_case_or_404(deps, accessor, case_id, "case.update")
    scope = EventScope(case.firm_id, case.id)
    found = _event_or_404(deps, scope, event_id)
    if found.generated:
        raise ValidationError("a generated deadline cannot be deleted — dismiss it")
    if not _event_store(deps).delete(scope, event_id):
        raise NotFoundError("event not found")
    _log("case event deleted", found)


# ── Firm scope ──────────────────────────────────────────────────


@router.get("/v1/firm/events")
def list_firm_events(accessor: Viewer, deps: Deps) -> wire.EventList:
    events = _event_store(deps).list_for_scope(EventScope(accessor.firm_id))
    return wire.EventList(events=[event(e) for e in events])


@router.post("/v1/firm/events", status_code=201)
def create_firm_event(
    accessor: Editor, _cap: Capped, body: wire.EventDraft, deps: Deps
) -> wire.Event:
    draft = _draft(body)
    _check_attendees(deps, accessor, draft)
    created = create_event(
        draft, scope=EventScope(accessor.firm_id), created_by=accessor.subject
    )
    _event_store(deps).create(created)
    _log("firm event created", created)
    return event(created)


@router.get("/v1/firm/events/{event_id}", responses=responses(404))
def read_firm_event(event_id: str, accessor: Viewer, deps: Deps) -> wire.Event:
    return event(_event_or_404(deps, EventScope(accessor.firm_id), event_id))


@router.put("/v1/firm/events/{event_id}", responses=responses(404))
def replace_firm_event(
    event_id: str, accessor: Editor, _cap: Capped, body: wire.EventDraft, deps: Deps
) -> wire.Event:
    draft = _draft(body)
    _check_attendees(deps, accessor, draft)
    scope = EventScope(accessor.firm_id)
    updated = replace_event(_event_or_404(deps, scope, event_id), draft)
    if not _event_store(deps).put(updated):
        raise NotFoundError("event not found")
    _log("firm event updated", updated)
    return event(updated)


@router.patch("/v1/firm/events/{event_id}", responses=responses(404))
def dismiss_firm_event(
    event_id: str,
    accessor: Editor,
    _cap: Capped,
    body: wire.EventDismissal,
    deps: Deps,
) -> wire.Event:
    dismissed = parse_dismissal(body.model_dump(exclude_unset=True))
    scope = EventScope(accessor.firm_id)
    updated = set_dismissed(_event_or_404(deps, scope, event_id), dismissed)
    if not _event_store(deps).put(updated):
        raise NotFoundError("event not found")
    _log("firm event dismissal changed", updated)
    return event(updated)


@router.delete("/v1/firm/events/{event_id}", status_code=204, responses=responses(404))
def delete_firm_event(event_id: str, accessor: Editor, deps: Deps) -> None:
    scope = EventScope(accessor.firm_id)
    found = _event_or_404(deps, scope, event_id)
    if not _event_store(deps).delete(scope, event_id):
        raise NotFoundError("event not found")
    _log("firm event deleted", found)
