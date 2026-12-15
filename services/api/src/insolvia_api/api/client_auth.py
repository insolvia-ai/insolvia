"""The client-portal principal (ADR 0023): `Client` and `ClientPrincipal`.

The second authenticating dependency in this service, and the only one a
`/v1/portal/` route may take. It does in ONE step what staff routes split
across `StaffPrincipal` and `Member`, because the portal has no
`/v1/me`-style route that must answer for a caller with nothing to resolve:

    @router.get("/v1/portal/me")
    def portal_me(client: Client) -> wire.PortalMe: ... # 401 not a portal token,
                                                    # 403 no live access

`principal: ClientPrincipal` is the token alone, for an `origin`.

## What it verifies, and against what

The token's `client_id` must equal `AUTH_PORTAL_CLIENT_ID` — the portal's own
app client, and nothing else. A staff token names the web client and fails
here with INVALID_CLIENT; a portal token fails every staff route the same way
in reverse. The two ids must differ or nothing verifies at all
(`insolvia_core.auth.portal_settings_or_raise`): disjointness IS the audience
check, since Cognito access tokens carry no `aud` (ADR 0016's pattern).

## What it resolves, and why by primary key

The client's portal access (`insolvia_core.portal_access`, #501). The
subject's LIVE rows answer "which firm" — revoked rows are ignored, so a
revoked one never turns a request into a 500 — and the one row is then
re-read by PRIMARY KEY, so a revocation takes effect on the very next
request. More than one live row cannot happen until #491 (a second firm's
invitation stays refused) and is a 403 with a logged reason, never a guess.
Then the firm, so a suspended firm's clients are suspended with it. Nothing
is cached beyond the request: revoked access that kept working would be the
one staleness that is a security property.

## The case check — `PortalCaseDep`

Every `/v1/portal/cases/{case_id}/` route takes `case: PortalCaseDep`, which
reads `case_id` from the path and hands the route a `PortalCase` (the case
id, the roles, the public status) — so a route never holds a case id it has
not checked. A case passes when it belongs to the client's firm, has a debtor
naming this client (the per-case shared-login fact adds the other role), and
is not hidden for them. Anything else is a 404 — the same answer as a case
that does not exist — and a `denied` row under the case.
tests/unit/test_portal_routes.py walks the route table to prove every such
route takes it.

## What a refusal records

Access that exists and no longer admits its holder — revoked, or its firm
suspended — answers 403 AND writes a `denied` access-log row under the
client (`CLIENT#<client_id>`), the login's subject as principal. A subject
with no live access leaves only the metadata log line. The action is
`portal.read` for a safe method and `portal.answer` otherwise — the verb the
request would have been.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Annotated, NoReturn

from fastapi import Depends, Request, Security
from fastapi.security import HTTPAuthorizationCredentials
from insolvia_core.access import ClientAccessor
from insolvia_core.access_log import record_access
from insolvia_core.auth import (
    AuthenticationError,
    AuthSettings,
    portal_settings_or_raise,
)
from insolvia_core.errors import ForbiddenError, NotFoundError
from insolvia_core.portal_access import (
    INVITED,
    CasePublicStatus,
    PortalAccess,
    activate,
    case_roles,
)
from insolvia_core.ports import PortalAccessStore

from insolvia_api.api.auth import (
    Principal,
    bearer_scheme,
    verify_token,
)
from insolvia_api.api.dependencies import ApiDependencies, Deps

logger = logging.getLogger(__name__)

# One message for every reason, `member`'s rule: "your access was
# withdrawn", "you were never invited" and "your lawyer's firm is suspended"
# are the same instruction — talk to your law firm — and which one it is
# belongs to the firm, not to this response body.
_REFUSED = "you do not have access to a case through the client portal"

_SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def portal_settings(deps: ApiDependencies) -> AuthSettings:
    config = deps.config
    return portal_settings_or_raise(
        config.auth_issuer_url,
        config.auth_portal_client_id,
        staff_client_id=config.auth_client_id,
    )


@dataclass(frozen=True)
class PortalCase:
    """A case the portal's case check passed for this request: its id, the
    filing roles the client answers for on it, and its public status."""

    case_id: str
    roles: tuple[str, ...]
    status: CasePublicStatus


def portal_access_store(deps: ApiDependencies) -> PortalAccessStore:
    store = deps.portal_access_store
    if store is None:
        # A composition bug, not a caller error — the same rule
        # find_accessor applies to a missing firm store.
        raise RuntimeError("portal access store is not composed")
    return store


def _action(method: str) -> str:
    return "portal.read" if method in _SAFE_METHODS else "portal.answer"


def _refuse(
    deps: ApiDependencies, access: PortalAccess, *, method: str, reason: str
) -> NoReturn:
    """Access that no longer admits its holder: log the denial under the
    client, then 403."""
    access_log = deps.access_log
    if access_log is None:
        raise RuntimeError("access log is not composed")
    access_log.record(
        record_access(
            client_id=access.client_id,
            principal=access.subject,
            action=_action(method),
            outcome="denied",
        )
    )
    # A category, never the subject or the client.
    logger.info("client unresolved", extra={"reason": reason})
    raise ForbiddenError(_REFUSED)


def resolve_client(
    deps: ApiDependencies, principal: Principal, *, method: str
) -> ClientAccessor:
    """The caller's live portal access and active firm, or a 403. `method`
    is the request's, for the verb a refusal records."""
    store = portal_access_store(deps)
    found = store.find(principal.subject)
    if not found:
        logger.info("client unresolved", extra={"reason": "no_access"})
        raise ForbiddenError(_REFUSED)
    if len(found) > 1:
        # Cannot happen until #491 lets a second firm invite a login.
        logger.warning("client unresolved", extra={"reason": "more_than_one_firm"})
        raise ForbiddenError(_REFUSED)

    # Re-read by primary key: a revocation must apply on the next request.
    access = store.get(found[0].firm_id, found[0].client_id)
    if access is None or access.subject != principal.subject:
        logger.info("client unresolved", extra={"reason": "no_access"})
        raise ForbiddenError(_REFUSED)
    if not access.live:
        _refuse(deps, access, method=method, reason="access_revoked")

    firm_store = deps.firm_store
    if firm_store is None:
        raise RuntimeError("firm store is not composed")
    firm = firm_store.get_firm(access.firm_id)
    if firm is None or firm.status != "active":
        _refuse(deps, access, method=method, reason="firm_not_active")

    if access.status == INVITED:
        # The first request after the client's first sign-in. Written here,
        # once, rather than on every request.
        activated = store.update(activate(access))
        if activated is None:
            raise ForbiddenError(_REFUSED)
        access = activated

    return ClientAccessor(firm=firm, access=access)


def check_case(
    deps: ApiDependencies, client: ClientAccessor, case_id: str
) -> PortalCase | None:
    """The portal's case check — the one place it is written: the case's
    debtors name this client (or a shared login extends them), it is not
    hidden for them, and it belongs to their firm. None otherwise."""
    if deps.case_store is None or deps.debtor_store is None:
        raise RuntimeError("the case and debtor stores are not composed")
    facts = next(
        (
            fact
            for fact in portal_access_store(deps).case_facts(case_id)
            if fact.client_id == client.client_id
        ),
        None,
    )
    roles = case_roles(
        client.client_id, deps.debtor_store.list_for_case(case_id), facts
    )
    if not roles:
        return None
    status = deps.case_store.public_status(client, case_id)
    if status is None:
        return None
    return PortalCase(case_id=case_id, roles=roles, status=status)


def record_portal(
    deps: ApiDependencies, client: ClientAccessor, case: PortalCase, action: str
) -> None:
    """A `portal.read` / `portal.answer` row for the checked case, carrying
    the client."""
    access_log = deps.access_log
    if access_log is None:
        raise RuntimeError("access log is not composed")
    access_log.record(
        record_access(
            case_id=case.case_id,
            principal=client.subject,
            action=action,
            about_client_id=client.client_id,
        )
    )


# --- FastAPI ----------------------------------------------------------------


def client_principal(
    request: Request,
    deps: Deps,
    _scheme: Annotated[HTTPAuthorizationCredentials | None, Security(bearer_scheme)],
) -> Principal:
    """401 unless the request carries a valid CLIENT-PORTAL token. For an
    `origin` (ADR 0023 § Writes takes `app_client_id` and `subject` from here,
    never a body)."""
    try:
        return verify_token(
            deps, portal_settings(deps), request.headers.get("Authorization")
        )
    except AuthenticationError as error:
        logger.info(
            "portal authentication rejected", extra={"reason": error.reason.value}
        )
        raise


ClientPrincipal = Annotated[Principal, Depends(client_principal)]


def client(request: Request, deps: Deps, principal: ClientPrincipal) -> ClientAccessor:
    """403 unless the portal caller holds live portal access in an active
    firm."""
    return resolve_client(deps, principal, method=request.method)


Client = Annotated[ClientAccessor, Depends(client)]


def portal_case(
    case_id: str, request: Request, deps: Deps, client: Client
) -> PortalCase:
    """The case check for a `/v1/portal/cases/{case_id}/` route. A case that
    fails it is a 404, recorded as a `denied` row under the case."""
    checked = check_case(deps, client, case_id)
    if checked is None:
        access_log = deps.access_log
        if access_log is None:
            raise RuntimeError("access log is not composed")
        access_log.record(
            record_access(
                case_id=case_id,
                principal=client.subject,
                action=_action(request.method),
                outcome="denied",
                about_client_id=client.client_id,
            )
        )
        raise NotFoundError("case not found")
    return checked


PortalCaseDep = Annotated[PortalCase, Depends(portal_case)]
