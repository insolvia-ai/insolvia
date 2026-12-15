"""The attorney's own CM/ECF credential (ADR 0024, guardrail 3): enrol,
status and revoke under `/v1/me/filing-credentials`.

UNDER `/v1/me`, AND THAT IS THE AUTHORIZATION. There is no attorney id in
any URL or body: the credential's owner is the token's subject, always, so
only the owner enrols, reads the status of, or revokes a credential — and an
admin holding every feature still cannot reach somebody else's, because the
item's partition IS the caller (insolvia_core.filing_credentials). A
credential id that belongs to another attorney is not found: 404, the
anti-oracle answer.

GATED BY `electronic_filing`, hidden for every role by default
(insolvia_core.firms) — the feature flag for a path that is unfinished until
ADR 0024's PRs 5-8 land. An admin grants it per attorney.

THE API SEALS AND CANNOT OPEN. The dependencies hold a
`FilingCredentialSealer` and no opener; the key policy denies this
service's role Decrypt besides. Nothing these routes return contains the
password, the seed or the envelope — `credential_json` is the only
serializer, and its key set is pinned in core's tests — and
`schemas/filing_credentials.FilingCredential`, the response model, holds
exactly that set.

NO CREDENTIAL WITHOUT A SIGNED AUTHORIZATION (guardrail 2). Enrolment
answers 403 until the caller has signed the current text at
`/v1/me/filing-authorization` (below), and withdrawing that signature
destroys every credential they hold.

Every response is `Cache-Control: no-store`: the enrolment's request body is
the one place a TOTP seed crosses a client, and nothing in front of this
service should be invited to keep any of the exchange.
"""

from __future__ import annotations

import logging
import re
import time
from typing import Annotated, Final

from fastapi import APIRouter, Depends, Response
from insolvia_core.access import Accessor
from insolvia_core.errors import NotFoundError
from insolvia_core.filing_authorization import (
    SIGNATURE_MAX_AGE_SECONDS,
    FilingAuthorization,
    authorization_json,
    current_authorization,
    sign_authorization,
    text_json,
)
from insolvia_core.filing_credentials import (
    credential_json,
    enrol_credential,
    list_credentials,
    parse_enrolment,
    revoke_credential,
    withdraw_authorization,
)
from insolvia_core.firms import ADD_EDIT, ELECTRONIC_FILING, VIEW_ONLY
from insolvia_core.ports import (
    AccessLog,
    FilingAuthorizationStore,
    FilingCredentialSealer,
    FilingCredentialStore,
)

from insolvia_api.api.auth import StaffPrincipal, fresh_sign_in, permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import filing_credentials as wire

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["filing-credentials"])

# A login, a password and a seed. 4 KiB is generous; the cap refuses a body
# that is not an enrolment before anything parses it.
MAX_REQUEST_BYTES: Final = 4 * 1024

_CREDENTIAL_ID_RE: Final = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\Z"
)

Viewer = Annotated[Accessor, Depends(permitted(ELECTRONIC_FILING, VIEW_ONLY))]
Editor = Annotated[Accessor, Depends(permitted(ELECTRONIC_FILING, ADD_EDIT))]
# A parameter rather than a decorator dependency, so it runs AFTER the
# permission check: a refused caller learns nothing about the body cap.
BodyCap = Annotated[None, Depends(max_body(MAX_REQUEST_BYTES))]


def _vault(
    deps: ApiDependencies,
) -> tuple[FilingCredentialStore, FilingCredentialSealer, AccessLog]:
    if (
        deps.filing_credential_store is None
        or deps.filing_credential_sealer is None
        or deps.access_log is None
    ):
        raise RuntimeError("the filing-credential vault is not composed")
    return deps.filing_credential_store, deps.filing_credential_sealer, deps.access_log


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


@router.get("/v1/me/filing-credentials")
def list_filing_credentials(
    accessor: Viewer, deps: Deps, response: Response
) -> wire.FilingCredentials:
    """STATUS — the caller's own credentials, plain attributes only. Opens
    nothing, so it writes no access row (access_log's note on why there is
    no credential.read)."""
    store, _, _ = _vault(deps)
    found = list_credentials(
        firm_id=accessor.firm_id, attorney_id=accessor.subject, store=store
    )
    _no_store(response)
    return wire.FilingCredentials(
        credentials=[
            wire.FilingCredential.model_validate(credential_json(c)) for c in found
        ]
    )


@router.post("/v1/me/filing-credentials", status_code=201, responses=responses(409))
def enrol_filing_credential(
    body: wire.FilingCredentialEnrolment,
    accessor: Editor,
    _cap: BodyCap,
    deps: Deps,
    response: Response,
) -> wire.FilingCredential:
    """ENROL — seal and store. Answers the status view, never an echo."""
    store, sealer, access_log = _vault(deps)
    enrolment = parse_enrolment(body.model_dump(exclude_unset=True))
    credential = enrol_credential(
        enrolment,
        firm_id=accessor.firm_id,
        attorney_id=accessor.subject,
        sealer=sealer,
        store=store,
        access_log=access_log,
        authorizations=_authorization_store(deps),
    )
    # Metadata only (GLBA, and this is a court credential besides): that an
    # enrolment happened, never the login, never the subject.
    logger.info("filing credential enrolled")
    _no_store(response)
    return wire.FilingCredential.model_validate(credential_json(credential))


@router.delete(
    "/v1/me/filing-credentials/{credential_id}",
    status_code=204,
    responses=responses(404),
)
def revoke_filing_credential(
    credential_id: str, accessor: Editor, deps: Deps, response: Response
) -> None:
    """REVOKE — destroy the item. 204; 404 when the caller has no such
    credential (theirs never existed, or it is somebody else's)."""
    store, _, access_log = _vault(deps)
    if not _CREDENTIAL_ID_RE.match(credential_id):
        raise NotFoundError("filing credential not found")
    if not revoke_credential(
        credential_id,
        firm_id=accessor.firm_id,
        attorney_id=accessor.subject,
        store=store,
        access_log=access_log,
    ):
        raise NotFoundError("filing credential not found")
    logger.info("filing credential revoked")
    _no_store(response)


# ── The written authorization (ADR 0024, guardrail 2) ───────────
#
# `/v1/me/filing-authorization`: the text to read, the caller's signature
# over it, and its withdrawal. Same owner rule as the credentials — the
# signer is the token's subject, always — and the same feature gate.
#
# SIGNING NEEDS A FRESH SIGN-IN: `fresh_sign_in` refuses an `auth_time`
# older than SIGNATURE_MAX_AGE_SECONDS with a 403 `ReauthenticationRequired`,
# and the domain function checks it again, so the rule holds for any future
# caller too. WITHDRAWING DOES NOT, and is gated at VIEW_ONLY rather than
# ADD_EDIT: it only ever takes authority away, so an attorney an admin has
# since restricted can still withdraw.


def _authorization_store(deps: ApiDependencies) -> FilingAuthorizationStore:
    store = deps.filing_authorization_store
    if store is None:
        raise RuntimeError("the filing authorization store is not composed")
    return store


def _authorization_view(
    authorization: FilingAuthorization | None, accessor: Accessor
) -> wire.FilingAuthorization:
    return wire.FilingAuthorization.model_validate(
        {
            "text": text_json(),
            **authorization_json(
                authorization, firm_id=accessor.firm_id, attorney_id=accessor.subject
            ),
        }
    )


def _fresh_signer(principal: StaffPrincipal) -> int:
    """A dependency, so a stale sign-in is refused before the body is read,
    as it was."""
    return fresh_sign_in(principal, SIGNATURE_MAX_AGE_SECONDS)


@router.get("/v1/me/filing-authorization")
def read_filing_authorization(
    accessor: Viewer, deps: Deps, response: Response
) -> wire.FilingAuthorization:
    """The text as it ships (version, digest, body) and the caller's
    signature, with `current` saying whether it is over that text."""
    _no_store(response)
    return _authorization_view(
        current_authorization(
            firm_id=accessor.firm_id,
            attorney_id=accessor.subject,
            store=_authorization_store(deps),
        ),
        accessor,
    )


@router.post("/v1/me/filing-authorization", status_code=201, responses=responses(409))
def sign_filing_authorization(
    body: wire.AuthorizationSigning,
    accessor: Editor,
    fresh: Annotated[int, Depends(_fresh_signer)],
    _cap: BodyCap,
    deps: Deps,
    response: Response,
) -> wire.FilingAuthorization:
    """SIGN — `{text_version, text_digest}`, the pair the client rendered.
    201 with the view; 403 ReauthenticationRequired for a stale sign-in;
    409 for a text that is not the one that ships, or a second signature."""
    _, _, access_log = _vault(deps)
    signed = sign_authorization(
        body.model_dump(exclude_unset=True),
        firm_id=accessor.firm_id,
        attorney_id=accessor.subject,
        authenticated_at=fresh,
        now=time.time(),
        store=_authorization_store(deps),
        access_log=access_log,
    )
    logger.info("filing authorization signed")
    _no_store(response)
    return _authorization_view(signed, accessor)


@router.delete("/v1/me/filing-authorization", responses=responses(404))
def withdraw_filing_authorization(
    accessor: Viewer, deps: Deps, response: Response
) -> wire.AuthorizationWithdrawal:
    """WITHDRAW, which destroys every stored login. 200 with how many were
    destroyed; 404 when nothing is signed."""
    store, _, access_log = _vault(deps)
    destroyed = withdraw_authorization(
        firm_id=accessor.firm_id,
        attorney_id=accessor.subject,
        authorizations=_authorization_store(deps),
        store=store,
        access_log=access_log,
    )
    logger.info("filing authorization withdrawn")
    _no_store(response)
    return wire.AuthorizationWithdrawal(credentials_revoked=destroyed)
