"""Authentication and the accessor, for both sides of the migration (issue
#79 / 7.4; ADR 0031).

**FastAPI routes** take a parameter, and the dependency does the checking:

    from insolvia_api.api.auth import Member, StaffPrincipal, permitted

    @router.get("/v1/courts", response_model=CourtsRelease)
    def list_courts(accessor: Member) -> CourtsRelease: ...       # 401, 403

    @router.post("/v1/cases")
    def create_case(
        accessor: Annotated[Accessor, Depends(permitted(CASES, ADD_EDIT))],
    ) -> ...: ...

`StaffPrincipal` is "who are you" (401), `MaybeMember` resolves the firm
without requiring one (`/v1/me` only), `Member` requires one (403), and
`permitted(feature, level)` adds the permission check (403). A parameter
cannot be "applied in the wrong order", which retires the placement rule
below for every migrated route.

**Flask routes**, until their group moves, keep the decorators this
docstring was first written for:

This is the FIRST decorator in this codebase, so it sets the pattern. The
shape to copy:

    from insolvia_api.api.auth import current_principal, require_auth

    @blueprint.get("/v1/thing")
    @require_auth
    def read_thing() -> ResponseReturnValue:
        principal = current_principal()
        ...

`@require_auth` goes **below** the route decorator — Flask registers whatever
function `@blueprint.get` receives, so the auth wrapper has to be applied
first or the route would point at the unwrapped view and the check would
silently never run. That ordering is the one easy way to get this wrong.

## Opt-in, not opt-out

Routes are public unless they say otherwise. A global `before_request` guard
with an exemption list is the alternative, and it is worse here: this service
has three deliberately public routes (`/health`, `POST /v1/waitlist`,
`POST /v1/unsubscribe` — see their docstrings for why each one is), and an
exemption list drifts silently as routes are added. A decorator is visible in
the diff that adds the route.

The trade-off is real and worth naming: forgetting `@require_auth` leaves a
route open. That is why the decorator is loud, documented here, and why
`/me`'s test asserts the unauthenticated case rather than only the happy one.

## Three states, not two

A route is public, authenticated, or authenticated-and-permitted. The third
arrived with firms and it is a genuinely different failure:

    @blueprint.post("/v1/cases")
    @require_auth                          # 401 — who are you
    @requires(CASES, ADD_EDIT)             # 403 — what may you do
    def create_case_route(): ...

`require_auth` still does authentication and nothing else. Resolving which
firm the caller belongs to is `current_accessor()`, called by the route or by
`@requires`, and it answers **403** for a signed-in user who is not in a firm.
That separation is load-bearing rather than tidy: `/v1/me` must keep working
for somebody who has just signed up and has not been added to a firm yet, and
it could not if authentication itself required one.

## Fail closed

Every failure — no header, malformed header, bad signature, expired, wrong
issuer, wrong client, wrong token_use, unknown kid, **and no auth config on
this deployment at all** — is a 401 with the same body. There is no branch
anywhere below in which a missing key, a missing setting, or a missing
provider results in the request proceeding.

## Logging

A rejection logs the coarse `AuthFailureReason` category and nothing else.
Never the token, never a claim, never `sub` — the request log is metadata
only (GLBA), and this line holds to the same rule.
"""

from __future__ import annotations

import functools
import logging
import time
from collections.abc import Callable
from typing import Annotated, Any, TypeVar, cast

from fastapi import Depends, Request, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from flask import g, jsonify, request
from flask.typing import ResponseReturnValue
from insolvia_core.access import Accessor
from insolvia_core.auth import (
    AuthenticationError,
    AuthFailureReason,
    AuthSettings,
    bearer_token,
    key_id,
    require_recent_authentication,
    settings_or_raise,
    verify_access_token,
)
from insolvia_core.auth import Principal as Principal
from insolvia_core.errors import ForbiddenError

from insolvia_api.api.dependencies import ApiDependencies, Deps, dependencies
from insolvia_api.api.errors import UNAUTHORIZED, body_json

logger = logging.getLogger(__name__)

# One body for every 401 (api/errors.UNAUTHORIZED), as Flask sends it.
UNAUTHORIZED_BODY = body_json(UNAUTHORIZED)

_PRINCIPAL_KEY = "insolvia_principal"
_ACCESSOR_KEY = "insolvia_accessor"

# ONE MESSAGE FOR EVERY REASON. "You were disabled", "you were never added"
# and "your firm is suspended" are the same instruction to the caller — talk
# to your firm's admin — and which one it is belongs to the firm rather than
# to this endpoint's response body.
NOT_IN_FIRM = "your account is not active in a firm"

View = TypeVar("View", bound=Callable[..., ResponseReturnValue])

# Which principal class a registered view admits, stamped by the decorator
# that authenticates it: `staff` by `require_auth`, `client` by
# `api/client_auth.require_client` (ADR 0023). tests/unit/test_portal_routes.py
# reads it off every rule in the URL map — the static half of the proof that
# every /v1/portal/ route admits clients and no other route does. The FastAPI
# half reads the dependency instead (tests/unit/test_wire.py).
PRINCIPAL_CLASS_ATTRIBUTE = "insolvia_principal_class"
STAFF = "staff"
CLIENT = "client"

# Declares the scheme in the spec, so /docs offers "Authorize". It verifies
# nothing: `verify_token` reads the raw header, because the failure category
# (missing vs malformed) is what the log records.
bearer_scheme = HTTPBearer(
    auto_error=False, description="The Cognito access token", scheme_name="cognito"
)


# --- The shared pieces: explicit inputs, no framework. ----------------------


def verify_token(
    deps: ApiDependencies, settings: AuthSettings, authorization: str | None
) -> Principal:
    """The bearer token in `authorization`, verified against `settings` — the
    one implementation both principal classes and both frameworks share, so
    the cryptographic half cannot drift between them.

    Raises AuthenticationError for every rejection. Composed from the pure
    pieces in core/auth.py plus exactly one impure step — asking the
    JwksProvider port for the key named by the token's `kid`.
    """
    provider = deps.jwks_provider
    if provider is None:
        # Configured issuer/client but no provider composed: a broken
        # deployment, not a caller error. Still 401 — never "allow".
        raise AuthenticationError(AuthFailureReason.NOT_CONFIGURED)

    token = bearer_token(authorization)
    signing_key = provider.signing_key(key_id(token))
    return verify_access_token(token, signing_key=signing_key, settings=settings)


def staff_settings(deps: ApiDependencies) -> AuthSettings:
    """STAFF means the web app client: `AUTH_CLIENT_ID`, compared for equality.
    A client-portal token names a different client and fails with
    INVALID_CLIENT — which is the whole of why a debtor's token reaches no
    staff route, with no role check to forget (ADR 0023)."""
    return settings_or_raise(deps.config.auth_issuer_url, deps.config.auth_client_id)


def find_accessor(deps: ApiDependencies, subject: str) -> Accessor | None:
    """The subject's accessor, or None if they are not active in an active firm.

    TWO READS, and worth stating because this is the hottest path in the
    service. One resolves the firm user through the by-subject index; one
    fetches the firm itself. The second exists so a SUSPENDED firm is actually
    suspended — the alternative is a status field that lies, or bulk-disabling
    every user of a firm that stops paying. Neither is cached beyond the
    request: a cache here would mean a permission an admin has just revoked
    keeps working, which is the one place staleness is a security property
    rather than a latency one.
    """
    if deps.firm_store is None:
        # A composition bug, not a caller error: api_lambda.py refuses to boot
        # without DATABASE_URL. It raises rather than returning None — a
        # deployment that cannot resolve anyone must not look like every user
        # being unprovisioned, which is a 403 nobody would investigate.
        raise RuntimeError("firm store is not composed")

    user = deps.firm_store.find_user(subject)
    if user is None or user.status != "active":
        logger.info("accessor unresolved", extra={"reason": "no_active_firm_user"})
        return None

    firm = deps.firm_store.get_firm(user.firm_id)
    if firm is None or firm.status != "active":
        logger.info("accessor unresolved", extra={"reason": "firm_not_active"})
        return None

    return Accessor(firm=firm, user=user)


def check_permission(accessor: Accessor, feature: str, level: str) -> None:
    """403 unless the caller's firm grants them `level` on `feature`."""
    if not accessor.may(feature, level):
        # The FEATURE is logged, never the subject. Which permission a named
        # person lacks is exactly the kind of thing a request log must not
        # accumulate.
        logger.info("permission refused", extra={"feature": feature})
        raise ForbiddenError("your firm has not granted you access to this")


def fresh_sign_in(principal: Principal, max_age_seconds: int) -> int:
    """The caller's `auth_time`, if they signed in within `max_age_seconds`;
    otherwise ReauthenticationRequiredError (403 `ReauthenticationRequired`).

    For the acts ADR 0024 requires a fresh sign-in for — signing the filing
    authorization (guardrail 2) and approving a filing (guardrail 1, PR 6).
    The rule is `insolvia_core.auth.require_recent_authentication`; this is
    the request's clock and principal applied to it.
    """
    return require_recent_authentication(
        principal.authenticated_at, now=time.time(), max_age_seconds=max_age_seconds
    )


# --- FastAPI: dependencies a route takes as parameters. ---------------------


def staff_principal(
    request: Request,
    deps: Deps,
    _scheme: Annotated[HTTPAuthorizationCredentials | None, Security(bearer_scheme)],
) -> Principal:
    """401 unless the request carries a valid STAFF access token."""
    try:
        return verify_token(
            deps, staff_settings(deps), request.headers.get("Authorization")
        )
    except AuthenticationError as error:
        # Category only. No token, no claims, no subject. The app's handler
        # answers the 401 (api/errors.UNAUTHORIZED).
        logger.info("authentication rejected", extra={"reason": error.reason.value})
        raise


StaffPrincipal = Annotated[Principal, Depends(staff_principal)]


def maybe_member(deps: Deps, principal: StaffPrincipal) -> Accessor | None:
    """THE ONE DEPENDENCY THAT RESOLVES WITHOUT REQUIRING — for `/v1/me`,
    which has to REPORT that a signed-in person has no firm rather than
    refusing them. Every other route wants `Member`."""
    return find_accessor(deps, principal.subject)


MaybeMember = Annotated[Accessor | None, Depends(maybe_member)]


def member(accessor: MaybeMember) -> Accessor:
    """The caller's firm and firm user, or a 403.

    Authenticated-but-unprovisioned is a 403, NOT a 401 and not a 404. The
    token is fine; it is a fact about their OWN account, so ForbiddenError
    applies rather than the anti-oracle 404 that other firms' case ids get.
    Resolved once per request: FastAPI caches a dependency within one.
    """
    if accessor is None:
        raise ForbiddenError(NOT_IN_FIRM)
    return accessor


Member = Annotated[Accessor, Depends(member)]


def permitted(feature: str, level: str) -> Callable[[Accessor], Accessor]:
    """A dependency: `Member`, and 403 unless the firm grants `level` on
    `feature`. `Annotated[Accessor, Depends(permitted(CASES, READ))]`."""

    def check(accessor: Member) -> Accessor:
        check_permission(accessor, feature, level)
        return accessor

    return check


# --- Flask: the decorators, for routes not yet migrated. --------------------


def authenticate() -> Principal:
    """Verify the request's bearer token as a STAFF token."""
    deps = dependencies()
    return verify_token(
        deps, staff_settings(deps), request.headers.get("Authorization")
    )


def verify_request_token(settings: AuthSettings) -> Principal:
    """`verify_token` over the Flask request."""
    return verify_token(dependencies(), settings, request.headers.get("Authorization"))


def require_auth(view: View) -> View:
    """Reject the request with 401 unless it carries a valid access token.

    On success the principal is on `flask.g` for `current_principal()`.
    """

    @functools.wraps(view)
    def wrapper(*args: Any, **kwargs: Any) -> ResponseReturnValue:
        try:
            principal = authenticate()
        except AuthenticationError as error:
            # Category only. No token, no claims, no subject.
            logger.info("authentication rejected", extra={"reason": error.reason.value})
            return jsonify(UNAUTHORIZED_BODY), 401
        setattr(g, _PRINCIPAL_KEY, principal)
        return view(*args, **kwargs)

    setattr(wrapper, PRINCIPAL_CLASS_ATTRIBUTE, STAFF)
    return cast("View", wrapper)


def current_principal() -> Principal:
    """The principal `require_auth` put on `g`.

    Raises if called from an unprotected view — that is a programming error,
    not a request the caller can provoke, so it is a 500 rather than a 401.
    """
    principal = getattr(g, _PRINCIPAL_KEY, None)
    if principal is None:
        raise RuntimeError("current_principal() requires @require_auth on the view")
    return cast("Principal", principal)


def require_fresh_sign_in(max_age_seconds: int) -> int:
    """`fresh_sign_in` for the Flask request's principal. Call it inside a
    view behind `@require_auth`."""
    return fresh_sign_in(current_principal(), max_age_seconds)


def resolve_accessor() -> Accessor | None:
    """`find_accessor` for the Flask request, cached on `g` — several routes
    resolve the accessor, and the pair of reads is done once per request."""
    cached = getattr(g, _ACCESSOR_KEY, None)
    if cached is not None:
        return cast("Accessor", cached)
    accessor = find_accessor(dependencies(), current_principal().subject)
    if accessor is not None:
        setattr(g, _ACCESSOR_KEY, accessor)
    return accessor


def current_accessor() -> Accessor:
    """The caller's firm and firm user, or a 403 (see `member`)."""
    accessor = resolve_accessor()
    if accessor is None:
        raise ForbiddenError(NOT_IN_FIRM)
    return accessor


def requires(feature: str, level: str) -> Callable[[View], View]:
    """Refuse the request with 403 unless the caller's firm grants them
    `level` on `feature`.

    Applied BELOW `@require_auth`, for the same reason `@require_auth` goes
    below the route decorator — a decorator that never wraps the registered
    view is a check that never runs. It resolves the accessor as a side
    effect, so an unprovisioned caller is refused here rather than reaching a
    handler that would have read a store with no firm to scope by.
    """

    def decorate(view: View) -> View:
        @functools.wraps(view)
        def wrapper(*args: Any, **kwargs: Any) -> ResponseReturnValue:
            check_permission(current_accessor(), feature, level)
            return view(*args, **kwargs)

        return cast("View", wrapper)

    return decorate
