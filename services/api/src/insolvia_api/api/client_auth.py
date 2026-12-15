"""The client-portal principal (ADR 0023): `Client` and `ClientPrincipal`.

The second authenticating dependency in this service, and the only one a
`/v1/portal/` route may take. It does in ONE step what staff routes split
across `StaffPrincipal` and `Member`, because the portal has no
`/v1/me`-style route that must answer for a caller with nothing to resolve:

    @router.get("/v1/portal/me")
    def portal_me(client: Client) -> wire.PortalMe: ... # 401 not a portal token,
                                                    # 403 no live binding

`principal: ClientPrincipal` is the token alone, for an `origin`.

## What it verifies, and against what

The token's `client_id` must equal `AUTH_PORTAL_CLIENT_ID` — the portal's own
app client, and nothing else. A staff token names the web client and fails
here with INVALID_CLIENT; a portal token fails every staff route the same way
in reverse. The two ids must differ or nothing verifies at all
(`insolvia_core.auth.portal_settings_or_raise`): disjointness IS the audience
check, since Cognito access tokens carry no `aud` (ADR 0016's pattern).

## What it resolves, and why by primary key

The binding (`insolvia_core.clients`). The by-subject index answers "which
firm", eventually consistently; the row is then re-read by PRIMARY KEY,
strongly consistent, so a revocation takes effect on the very next request
rather than whenever the index catches up. Then the firm, so a suspended firm's
clients are suspended with it — `member`'s second read, for the same
reason. Neither is cached beyond the request: a revoked binding that kept
working would be the one staleness that is a security property.

## What a refusal records

A binding that exists and no longer admits its holder — revoked, or its firm
suspended — answers 403 AND writes a `denied` access-log row against the
binding's case, the client's subject as principal: that is what a person
whose access was withdrawn trying anyway looks like, and it is the row ADR
0023's threat model promises. A subject with no binding at all has no case to
record against; it answers the same 403 and leaves only the metadata log line.

The action is `portal.read` for a safe method and `portal.answer` otherwise —
the verb the request would have been.
"""

from __future__ import annotations

import logging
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
from insolvia_core.clients import INVITED, ClientBinding, activate
from insolvia_core.errors import ForbiddenError
from insolvia_core.ports import ClientBindingStore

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


def _bindings(deps: ApiDependencies) -> ClientBindingStore:
    store = deps.client_binding_store
    if store is None:
        # A composition bug, not a caller error — the same rule
        # find_accessor applies to a missing firm store.
        raise RuntimeError("client binding store is not composed")
    return store


def _refuse(
    deps: ApiDependencies, binding: ClientBinding, *, method: str, reason: str
) -> NoReturn:
    """A binding that no longer admits its holder: log the denial against its
    case, then 403."""
    access_log = deps.access_log
    if access_log is None:
        raise RuntimeError("access log is not composed")
    access_log.record(
        record_access(
            case_id=binding.case_id,
            principal=binding.subject,
            action="portal.read" if method in _SAFE_METHODS else "portal.answer",
            outcome="denied",
        )
    )
    # A category, never the subject or the case.
    logger.info("client unresolved", extra={"reason": reason})
    raise ForbiddenError(_REFUSED)


def resolve_client(
    deps: ApiDependencies, principal: Principal, *, method: str
) -> ClientAccessor:
    """The caller's live binding and active firm, or a 403. `method` is the
    request's, for the verb a refusal records."""
    store = _bindings(deps)
    found = store.find(principal.subject)
    if found is None:
        logger.info("client unresolved", extra={"reason": "no_binding"})
        raise ForbiddenError(_REFUSED)

    # Re-read by primary key: the index is eventually consistent, the row is
    # not, and a revocation must not wait for the index.
    binding = store.get(found.firm_id, principal.subject)
    if binding is None:
        logger.info("client unresolved", extra={"reason": "no_binding"})
        raise ForbiddenError(_REFUSED)
    if not binding.live:
        _refuse(deps, binding, method=method, reason="binding_revoked")

    firm_store = deps.firm_store
    if firm_store is None:
        raise RuntimeError("firm store is not composed")
    firm = firm_store.get_firm(binding.firm_id)
    if firm is None or firm.status != "active":
        _refuse(deps, binding, method=method, reason="firm_not_active")

    if binding.status == INVITED:
        # The first request after the client's first sign-in. Written here,
        # once, rather than on every request: the store is asked only when
        # the status actually changes.
        activated = store.update(activate(binding))
        if activated is None:
            # Revoked-and-gone between the read and the write.
            raise ForbiddenError(_REFUSED)
        binding = activated

    return ClientAccessor(firm=firm, binding=binding)


# --- FastAPI ----------------------------------------------------------------


def client_principal(
    request: Request,
    deps: Deps,
    _scheme: Annotated[HTTPAuthorizationCredentials | None, Security(bearer_scheme)],
) -> Principal:
    """401 unless the request carries a valid CLIENT-PORTAL token. For an
    `origin` (ADR 0023 § Writes takes `client_id` and `subject` from here,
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
    """403 unless the portal caller holds a live binding in an active firm."""
    return resolve_client(deps, principal, method=request.method)


Client = Annotated[ClientAccessor, Depends(client)]
