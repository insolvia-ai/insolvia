"""Staff authentication (#209 / #212): a route authenticates by taking a
`principal: Staff` parameter, and is public otherwise.

The same shape as the tenant API's api/auth.py, with one structural
difference that IS the admin service's trust model: the verifier here speaks
the GOOGLE profile (`insolvia_core.auth.verify_google_id_token`) and only
that profile. A firm user's Cognito access token — valid, unexpired, signed
by AWS — dies in verification here, because it carries the wrong issuer, no
`aud`, and no `hd`. There is no role check to forget; the
signature-and-claims check is the boundary.

There is deliberately NO third state here. The tenant API separates
"authenticated" from "authenticated-and-permitted" because a signed-in user
may not be in a firm yet; a staff caller has no such intermediate — the
Workspace domain check inside verification is the whole authorization, and
every verified staff member may do everything this service offers. The day
that stops being true (read-only staff, say), the decision point is
`staff_principal_from_claims`, not a permissions table bolted on here.

Every failure, including missing configuration, raises AuthenticationError,
which the app answers with the one 401 body (api/errors.UNAUTHORIZED) — never
"allow".
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import Depends, Request, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from insolvia_core.auth import (
    AuthenticationError,
    AuthFailureReason,
    StaffPrincipal,
    bearer_token,
    google_settings_or_raise,
    key_id,
    verify_google_id_token,
)

from insolvia_admin.api.dependencies import AdminDependencies, Deps

logger = logging.getLogger(__name__)

# Declares the scheme in the spec, so /docs offers "Authorize". It verifies
# nothing: `authenticate` reads the raw header, because the failure category
# (missing vs malformed) is what the log records.
bearer_scheme = HTTPBearer(
    auto_error=False,
    description="A Google Workspace ID token",
    scheme_name="google",
)


def authenticate(deps: AdminDependencies, authorization: str | None) -> StaffPrincipal:
    """Verify `authorization`'s bearer token as a Google Workspace ID token.

    Raises AuthenticationError for every rejection, including missing
    configuration — a deployment without GOOGLE_CLIENT_ID answers 401 on
    every staff route, never "allow".
    """
    settings = google_settings_or_raise(
        deps.config.google_client_id, deps.config.workspace_domain
    )
    provider = deps.jwks_provider
    if provider is None:
        raise AuthenticationError(AuthFailureReason.NOT_CONFIGURED)

    token = bearer_token(authorization)
    signing_key = provider.signing_key(key_id(token))
    return verify_google_id_token(token, signing_key=signing_key, settings=settings)


def staff_principal(
    request: Request,
    deps: Deps,
    _scheme: Annotated[HTTPAuthorizationCredentials | None, Security(bearer_scheme)],
) -> StaffPrincipal:
    """401 unless the request carries a valid Workspace ID token."""
    try:
        return authenticate(deps, request.headers.get("Authorization"))
    except AuthenticationError as error:
        # Category only. No token, no claims, no subject.
        logger.info(
            "staff authentication rejected", extra={"reason": error.reason.value}
        )
        raise


Staff = Annotated[StaffPrincipal, Depends(staff_principal)]
