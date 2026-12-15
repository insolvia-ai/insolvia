"""The calendar read and the per-user ICS feed (issue 14.6 / #358).

    GET  /v1/calendar?from=&to=[&attendee=][&case_id=]   the window, as JSON
    GET  /v1/me/calendar.ics[?token=]                     the feed
    POST /v1/me/calendar-token                            mint / rotate
    DELETE /v1/me/calendar-token                          revoke

THE CALENDAR IS ONE FIRM-KEYED QUERY, THEN THE ACCESS RULE. The store hands
back every event of the firm in the window; this module keeps the firm's
own events, and of the case events only those on cases the caller may see
— `core/access.may_see_case` applied through the case store's own listing
for a linked-only user, so nothing here re-derives the rule. An admin or an
`access_all_cases` colleague skips the filter, because the firm key already
IS their rule.

THE FEED TAKES A SESSION OR A TOKEN, and the choice is argued in
core/calendar_feed.py: a calendar application cannot send a bearer token,
so a subscription needs a capability in the URL; a signed-in download does
not. Both resolve to one firm user and then run the identical read, so the
feed can never show an event the same person could not open in the app.
The token path resolves the user WITHOUT a principal dependency — it is the
one authenticated-by-something-else route in this service, and it answers
401 with the same body a bad bearer gets.
"""

from __future__ import annotations

import logging
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Security
from fastapi.responses import Response
from fastapi.security import HTTPAuthorizationCredentials
from insolvia_core.access import Accessor
from insolvia_core.errors import NotFoundError, ValidationError
from insolvia_core.fields import timestamp
from insolvia_core.firms import EVENTS, VIEW_ONLY
from insolvia_core.ports import CaseStore, FirmStore

from insolvia_api.api.auth import (
    bearer_scheme,
    maybe_member,
    member,
    permitted,
    staff_principal,
)
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import UNAUTHORIZED, ErrorBody, body_json, responses
from insolvia_api.api.routes.events import event
from insolvia_api.api.routing import WireJSONResponse, WireRoute
from insolvia_api.api.schemas import calendar as wire
from insolvia_api.core.calendar_feed import (
    CalendarToken,
    feed_token,
    hash_secret,
    mint_secret,
    render_ics,
    secret_matches,
    split_feed_token,
)
from insolvia_api.core.events import (
    MAX_EVENT_SPAN_DAYS,
    Event,
    day_instant,
    end_instant,
)
from insolvia_api.core.ports import CalendarTokenStore, EventStore

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["calendar"])

Viewer = Annotated[Accessor, Depends(permitted(EVENTS, VIEW_ONLY))]

# The widest window one read answers. A year of a firm's calendar is a few
# hundred rows; the cap exists so a client cannot ask for a decade.
MAX_WINDOW_DAYS = 400
# What the feed carries: the past two months (a deadline that just passed
# is still worth seeing) and the year ahead.
FEED_LOOKBACK_DAYS = 62
FEED_LOOKAHEAD_DAYS = 366


class CalendarResponse(Response):
    media_type = "text/calendar"


def _event_store(deps: ApiDependencies) -> EventStore:
    if deps.event_store is None:
        raise RuntimeError("event store is not composed")
    return deps.event_store


def _token_store(deps: ApiDependencies) -> CalendarTokenStore:
    if deps.calendar_token_store is None:
        raise RuntimeError("calendar token store is not composed")
    return deps.calendar_token_store


def _case_store(deps: ApiDependencies) -> CaseStore:
    if deps.case_store is None:
        raise RuntimeError("case store is not composed")
    return deps.case_store


def _firm_store(deps: ApiDependencies) -> FirmStore:
    if deps.firm_store is None:
        raise RuntimeError("firm store is not composed")
    return deps.firm_store


def _visible_case_ids(
    deps: ApiDependencies, accessor: Accessor
) -> frozenset[str] | None:
    """The cases this accessor may see, or None when that is every case in
    the firm. Walks the store's own listing — the by-assignee index for a
    linked-only user — so visibility here and on `GET /v1/cases` is one
    answer, not two."""
    if accessor.sees_every_case:
        return None
    store = _case_store(deps)
    ids: set[str] = set()
    cursor: str | None = None
    while True:
        page = store.list_for_accessor(accessor, limit=100, cursor=cursor)
        ids.update(c.id for c in page.cases)
        cursor = page.next_cursor
        if cursor is None:
            return frozenset(ids)


def _window(
    deps: ApiDependencies,
    accessor: Accessor,
    *,
    starting: date,
    ending: date,
    attendee: str | None = None,
    case_id: str | None = None,
) -> tuple[Event, ...]:
    """Every event the accessor may see that overlaps [starting, ending]."""
    # Widen the start by the longest an event may run — the index is keyed
    # on start, and the cap in core/events.py is what makes this exact.
    lower = day_instant(starting - timedelta(days=MAX_EVENT_SPAN_DAYS))
    upper = f"{ending.isoformat()}T23:59:59Z"
    candidates = _event_store(deps).list_for_firm(
        accessor.firm_id, starting_from=lower, until=upper
    )
    visible = _visible_case_ids(deps, accessor)
    window_start = day_instant(starting)
    kept: list[Event] = []
    for candidate in candidates:
        if end_instant(candidate) < window_start:
            continue
        if (
            candidate.case_id is not None
            and visible is not None
            and candidate.case_id not in visible
        ):
            continue
        if case_id is not None and candidate.case_id != case_id:
            continue
        if attendee is not None and attendee not in candidate.attendees:
            continue
        kept.append(candidate)
    return tuple(kept)


def _parse_date(raw: str | None, name: str) -> date:
    if raw is None or not raw.strip():
        raise ValidationError(f"{name} is required (YYYY-MM-DD)")
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as error:
        raise ValidationError(f"{name} must be a date in YYYY-MM-DD form") from error


@router.get("/v1/calendar", responses=responses(400))
def read_calendar(
    accessor: Viewer,
    deps: Deps,
    # Strings, not dates: the messages for a missing or malformed one are
    # this route's own (`_parse_date`).
    from_: Annotated[str | None, Query(alias="from")] = None,
    to: str | None = None,
    attendee: str | None = None,
    case_id: str | None = None,
) -> wire.CalendarWindow:
    """The events in a window, filtered per user and per case.

    `attendee=me` is the caller's own subject; any other value must be a
    subject (the client passes what the directory gave it). `case_id`
    narrows to one case — one the caller may see, or the answer is empty
    rather than a 404, because an empty month is not an oracle.
    """
    starting = _parse_date(from_, "from")
    ending = _parse_date(to, "to")
    if ending < starting:
        raise ValidationError("to must not precede from")
    if (ending - starting).days > MAX_WINDOW_DAYS:
        raise ValidationError(f"the window may span at most {MAX_WINDOW_DAYS} days")
    who = attendee or None
    if who == "me":
        who = accessor.subject
    events = _window(
        deps,
        accessor,
        starting=starting,
        ending=ending,
        attendee=who,
        case_id=case_id or None,
    )
    return wire.CalendarWindow(
        from_=starting.isoformat(),
        to=ending.isoformat(),
        events=[event(e) for e in events],
    )


# ── The feed ────────────────────────────────────────────────────


def _feed_for(deps: ApiDependencies, accessor: Accessor) -> Response:
    today = date.today()
    events = _window(
        deps,
        accessor,
        starting=today - timedelta(days=FEED_LOOKBACK_DAYS),
        ending=today + timedelta(days=FEED_LOOKAHEAD_DAYS),
    )
    return CalendarResponse(
        render_ics(events),
        headers={
            "Content-Disposition": 'attachment; filename="insolvia.ics"',
            "Cache-Control": "private, no-store",
        },
    )


def _accessor_from_token(deps: ApiDependencies, token: str) -> Accessor | None:
    """The firm user a feed token names, or None for any failure — a
    malformed token, an unknown subject, a disabled user, a suspended firm,
    a revoked or mismatched secret. One None for every reason, exactly as
    api/auth.py answers one 401 for every reason."""
    split = split_feed_token(token)
    if split is None:
        return None
    subject, secret = split
    firm_store = _firm_store(deps)
    user = firm_store.find_user(subject)
    if user is None or user.status != "active":
        return None
    firm = firm_store.get_firm(user.firm_id)
    if firm is None or firm.status != "active":
        return None
    stored = _token_store(deps).get(user.firm_id, subject)
    if stored is None or not secret_matches(stored, secret):
        return None
    accessor = Accessor(firm=firm, user=user)
    if not accessor.may(EVENTS, VIEW_ONLY):
        return None
    return accessor


@router.get(
    "/v1/me/calendar.ics",
    response_model=str,
    response_class=CalendarResponse,
    responses={
        401: {"model": ErrorBody, "description": "no valid token or session"},
        403: {"model": ErrorBody, "description": "signed in, and not permitted"},
    },
)
def read_calendar_feed(
    request: Request,
    deps: Deps,
    # Documents the session path; the token path sends no bearer at all.
    _scheme: Annotated[HTTPAuthorizationCredentials | None, Security(bearer_scheme)],
    token: str | None = None,
) -> Response:
    """The caller's calendar as ICS — by feed token, or by session.

    NO principal dependency, on purpose and documented at the top of this
    module: the token path has no bearer to verify. When no token is sent
    the ordinary session applies, through the same dependency functions and
    the same feature gate, so a signed-in download and a subscription see
    the same feed.
    """
    if token is not None:
        accessor = _accessor_from_token(deps, token)
        if accessor is None:
            logger.info("calendar feed rejected", extra={"reason": "bad_token"})
            return WireJSONResponse(body_json(UNAUTHORIZED), status_code=401)
        return _feed_for(deps, accessor)
    # The session path: the dependencies every other route takes, called.
    principal = staff_principal(request, deps, _scheme)
    session = member(maybe_member(deps, principal))
    return _feed_for(deps, permitted(EVENTS, VIEW_ONLY)(session))


@router.post("/v1/me/calendar-token", status_code=201)
def mint_calendar_token(accessor: Viewer, deps: Deps) -> wire.CalendarFeedToken:
    """Mint the caller's feed token — or rotate it, since the row is
    replaced and the old secret stops matching. The secret is returned ONCE,
    in this response, inside the feed URL; only its hash is stored."""
    secret = mint_secret()
    _token_store(deps).put(
        CalendarToken(
            firm_id=accessor.firm_id,
            subject=accessor.subject,
            secret_hash=hash_secret(secret),
            created_at=timestamp(),
        )
    )
    logger.info("calendar token minted")
    token = feed_token(accessor.subject, secret)
    return wire.CalendarFeedToken(
        token=token, feed_path=f"/v1/me/calendar.ics?token={token}"
    )


@router.delete("/v1/me/calendar-token", status_code=204, responses=responses(404))
def revoke_calendar_token(accessor: Viewer, deps: Deps) -> None:
    if not _token_store(deps).delete(accessor.firm_id, accessor.subject):
        raise NotFoundError("no calendar token to revoke")
    logger.info("calendar token revoked")
