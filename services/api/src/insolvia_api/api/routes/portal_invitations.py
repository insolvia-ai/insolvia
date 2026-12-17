"""Portal access — the FIRM side (ADR 0023; keyed to the client record since
#501, the spec in #489's resolution).

    GET  /v1/firm/clients/{client_id}/portal              the client's access
    POST /v1/firm/clients/{client_id}/portal/invitation   invite (no body)
    POST /v1/firm/clients/{client_id}/portal/resend       re-send it
    POST /v1/firm/clients/{client_id}/portal/revoke       withdraw access

    GET    /v1/cases/{case_id}/portal/clients             the case's panel
    PUT    /v1/cases/{case_id}/portal/clients/{client_id} {"hidden": bool}
    PUT    /v1/cases/{case_id}/portal/shared-login        {"clientId": …}
    DELETE /v1/cases/{case_id}/portal/shared-login        end it

Staff routes, gated on `client_portal` — hidden by default for every role.
The client routes also need `clients >= view_only` (the client record is
read); the case routes resolve the case through `CaseStore.get(accessor=...)`
FIRST, so a case the caller may not see is a 404 here as everywhere else.

## Two messages, one purpose each

Inviting calls `AdminCreateUser` — the one Cognito action this service's
role holds — and Cognito's own mail carries the temporary password, which
nothing here ever sees. Then the mailer carries the CONTEXT: which firm,
what to do, the portal URL, and no secret (core/mail.client_invitation_email).

## An address Cognito already knows

`UsernameExistsException` (our ConflictError) is resolved through THIS
firm's portal rows by email (`portal_access.login_for_existing_account`):
this client's own revoked login is reused; another client's live one is a
409; an account this firm has no row for — a colleague's staff account, or
another firm's client until #491 — is a 409, never a guess.

## Inviting ends shared logins answering for this client

If the client being invited is the OTHER debtor on a joint case whose
co-debtor's login answers for both, that shared login ends in the same
transaction as the invitation (`PortalAccessStore.invite`), with a
`portal.unshare` row per case.
"""

from __future__ import annotations

import contextlib
import logging
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.errors import ConflictError, FieldValidationError, NotFoundError
from insolvia_core.firm_clients import FirmClient
from insolvia_core.firms import ADD_EDIT, CLIENT_PORTAL, CLIENTS, VIEW_ONLY
from insolvia_core.portal_access import (
    CLIENT_ROLES,
    access_json,
    client_display_name,
    create_access,
    invitation_email,
    login_for_existing_account,
    refuse_reinvite,
    resent,
    revoke,
    shared_login_refusal,
)
from insolvia_core.portal_access import PortalAccess as Access
from insolvia_core.ports import AccessLog, DebtorStore, FirmStore, UserDirectory

from insolvia_api.api.auth import permitted
from insolvia_api.api.client_auth import portal_access_store
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas.portal_invitations import (
    ClientPortal,
    PortalAccess,
    PortalClient,
    PortalClients,
    PortalVisibility,
    PortalVisibilityState,
    SharedLogin,
    SharedLoginChoice,
)
from insolvia_api.core.mail import client_invitation_email, links_for

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["portal invitations"])

Reader = Annotated[Accessor, Depends(permitted(CLIENT_PORTAL, VIEW_ONLY))]
Editor = Annotated[Accessor, Depends(permitted(CLIENT_PORTAL, ADD_EDIT))]
# The client routes read the client record too.
READS_CLIENTS = Depends(permitted(CLIENTS, VIEW_ONLY))
SMALL_BODY = Depends(max_body(4 * 1024))


def _access_log(deps: ApiDependencies) -> AccessLog:
    log = deps.access_log
    if log is None:
        raise RuntimeError("access log is not composed")
    return log


def _firm_store(deps: ApiDependencies) -> FirmStore:
    store = deps.firm_store
    if store is None:
        raise RuntimeError("firm store is not composed")
    return store


def _debtors(deps: ApiDependencies) -> DebtorStore:
    store = deps.debtor_store
    if store is None:
        raise RuntimeError("debtor store is not composed")
    return store


def _user_directory(deps: ApiDependencies) -> UserDirectory:
    directory = deps.user_directory
    if directory is None:
        raise RuntimeError("user directory is not composed")
    return directory


def _wire_access(access: Access | None) -> PortalAccess | None:
    found = access_json(access)
    return None if found is None else PortalAccess.model_validate(found)


def _client_portal(client_id: str, access: Access | None) -> ClientPortal:
    return ClientPortal(client_id=client_id, portal=_wire_access(access))


def _record_client(
    deps: ApiDependencies,
    accessor: Accessor,
    client_id: str,
    action: str,
    *,
    found: bool = True,
) -> None:
    _access_log(deps).record(
        record_access(
            client_id=client_id,
            principal=accessor.subject,
            action=action,
            outcome="allowed" if found else "denied",
        )
    )


def _record_case(
    deps: ApiDependencies,
    accessor: Accessor,
    case_id: str,
    client_id: str,
    action: str,
    *,
    roles: tuple[str, ...] | None = None,
) -> None:
    _access_log(deps).record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action=action,
            roles=roles,
            about_client_id=client_id,
        )
    )


def _client_or_404(
    deps: ApiDependencies, accessor: Accessor, client_id: str, action: str
) -> FirmClient:
    """The firm's client record — another firm's id is the same 404."""
    found = _firm_store(deps).get_client(accessor.firm_id, client_id)
    if found is None:
        _record_client(deps, accessor, client_id, action, found=False)
        raise NotFoundError("client not found")
    return found


def _access_or_404(
    deps: ApiDependencies, accessor: Accessor, client_id: str, action: str
) -> tuple[FirmClient, Access]:
    client = _client_or_404(deps, accessor, client_id, action)
    access = portal_access_store(deps).get(accessor.firm_id, client_id)
    if access is None:
        raise NotFoundError("this client has not been invited to the portal")
    return client, access


def _send_context_mail(
    deps: ApiDependencies, accessor: Accessor, access: Access, client: FirmClient
) -> None:
    """The secret-free half of the invitation. A failure here is logged, not
    raised: the access row is written and Cognito's own mail has gone, so
    the client can already sign in — and the resend route sends this again."""
    config = deps.config
    email = client_invitation_email(
        access.email,
        links=links_for(config.marketing_origin),
        firm_name=accessor.firm.name,
        portal_url=f"{config.app_origin.rstrip('/')}/portal",
        recipient_name=client_display_name(client),
    )
    try:
        deps.mailer.send(
            email,
            # Stable per access and per send-time, so a Lambda retry of this
            # one request dedupes at the mailer while a deliberate re-send
            # (a new `updatedAt`) is a new message.
            idempotency_key=(
                f"client-invitation:{access.firm_id}:{access.client_id}:"
                f"{access.updated_at}"
            ),
        )
    except Exception:
        logger.warning("client invitation mail not sent")


# ── The client's access ─────────────────────────────────────────────


@router.get(
    "/v1/firm/clients/{client_id}/portal",
    dependencies=[READS_CLIENTS],
    responses=responses(404),
)
def get_client_portal(client_id: str, accessor: Reader, deps: Deps) -> ClientPortal:
    """The client's portal access, `null` before the first invitation —
    what the client page shows. Recorded as a `client.read`, refusals too."""
    _client_or_404(deps, accessor, client_id, "client.read")
    _record_client(deps, accessor, client_id, "client.read")
    access = portal_access_store(deps).get(accessor.firm_id, client_id)
    return _client_portal(client_id, access)


@router.post(
    "/v1/firm/clients/{client_id}/portal/invitation",
    status_code=201,
    dependencies=[READS_CLIENTS],
    responses=responses(404, 409),
)
def invite_portal_client(client_id: str, accessor: Editor, deps: Deps) -> ClientPortal:
    """Invite a client to the portal. No body: the address is the client
    record's. 400 for a client with no email or no case; 409 for live
    access, an archived client, or an address whose login is not this
    client's to use."""
    client = _client_or_404(deps, accessor, client_id, "portal.invite")
    case_ids = tuple(
        sorted({case for case, _ in _debtors(deps).roles_for_client(client_id)})
    )
    email = invitation_email(client, has_case=bool(case_ids))
    store = portal_access_store(deps)
    refuse_reinvite(store.get(accessor.firm_id, client_id))

    try:
        subject = _user_directory(deps).create_user(email)
    except ConflictError:
        subject = login_for_existing_account(
            client_id, store.find_by_email(accessor.firm_id, email)
        )

    access = create_access(
        firm_id=accessor.firm_id,
        client_id=client_id,
        subject=subject,
        email=email,
        invited_by=accessor.subject,
    )
    ended = store.invite(access, end_shares_on=case_ids)

    _record_client(deps, accessor, client_id, "portal.invite")
    for case_id, sharer in ended:
        _record_case(
            deps, accessor, case_id, sharer, "portal.unshare", roles=CLIENT_ROLES
        )
    _send_context_mail(deps, accessor, access, client)
    # No address, no subject, no name: that SOME client was invited is all a
    # request log needs.
    logger.info("portal client invited", extra={"shares_ended": len(ended)})
    return _client_portal(client_id, access)


@router.post(
    "/v1/firm/clients/{client_id}/portal/resend",
    dependencies=[READS_CLIENTS],
    responses=responses(404, 409),
)
def resend_portal_invitation(
    client_id: str, accessor: Editor, deps: Deps
) -> ClientPortal:
    """Re-send an invitation that has not been used yet (409 otherwise).

    Cognito re-sends its password mail (`MessageAction=RESEND`) unless the
    account has already chosen a password — a login reused from an earlier
    invitation — and then only our context mail goes."""
    client, access = _access_or_404(deps, accessor, client_id, "portal.resend")
    written = portal_access_store(deps).update(resent(access))
    if written is None:
        raise NotFoundError("this client has not been invited to the portal")
    # A ConflictError is a CONFIRMED account — a password of its own already.
    with contextlib.suppress(ConflictError):
        _user_directory(deps).resend_invite(written.email)

    _record_client(deps, accessor, client_id, "portal.resend")
    _send_context_mail(deps, accessor, written, client)
    logger.info("portal invitation re-sent")
    return _client_portal(client_id, written)


def revoke_access(
    deps: ApiDependencies, accessor: Accessor, client_id: str
) -> Access | None:
    """Revoke the client's live access, if any, with its `portal.revoke`
    row. The archive route calls this too: archiving revokes."""
    store = portal_access_store(deps)
    access = store.get(accessor.firm_id, client_id)
    if access is None or not access.live:
        return None
    written = store.update(revoke(access))
    if written is not None:
        _record_client(deps, accessor, client_id, "portal.revoke")
    return written


@router.post(
    "/v1/firm/clients/{client_id}/portal/revoke",
    dependencies=[READS_CLIENTS],
    responses=responses(404, 409),
)
def revoke_portal_client(client_id: str, accessor: Editor, deps: Deps) -> ClientPortal:
    """Withdraw a client's access. The row flips to `revoked` and is kept;
    the client's next request answers 403, bounded by their 1-hour access
    token. The Cognito account survives — this service holds no
    AdminDeleteUser. Revoking twice is a 409."""
    _, access = _access_or_404(deps, accessor, client_id, "portal.revoke")
    written = portal_access_store(deps).update(revoke(access))  # 409 if revoked
    if written is None:
        raise NotFoundError("this client has not been invited to the portal")
    _record_client(deps, accessor, client_id, "portal.revoke")
    logger.info("portal client revoked")
    return _client_portal(client_id, written)


# ── The case's portal panel and per-case facts ──────────────────────


def _visible_case(
    deps: ApiDependencies, case_id: str, accessor: Accessor, *, action: str
) -> None:
    """404 unless the caller may see the case — recording the refusal, as
    the case routes do, because walking case ids is what the log is for."""
    store = deps.case_store
    if store is None:
        raise RuntimeError("case store is not composed")
    if store.get(case_id, accessor=accessor) is None:
        _access_log(deps).record(
            record_access(
                case_id=case_id,
                principal=accessor.subject,
                action=action,
                outcome="denied",
            )
        )
        raise NotFoundError("case not found")


@router.get("/v1/cases/{case_id}/portal/clients", responses=responses(404))
def list_portal_clients(case_id: str, accessor: Reader, deps: Deps) -> PortalClients:
    """The case's debtors, each with their client's portal status, hidden
    flag and shared login. Recorded as a `case.read`."""
    _visible_case(deps, case_id, accessor, action="case.read")
    _access_log(deps).record(
        record_access(case_id=case_id, principal=accessor.subject, action="case.read")
    )
    store = portal_access_store(deps)
    facts = {fact.client_id: fact for fact in store.case_facts(case_id)}
    rows: list[PortalClient] = []
    for debtor in _debtors(deps).list_for_case(case_id):
        if debtor.client_id is None:
            continue
        fact = facts.get(debtor.client_id)
        rows.append(
            PortalClient(
                filing_role=debtor.filing_role,
                client_id=debtor.client_id,
                portal=_wire_access(store.get(accessor.firm_id, debtor.client_id)),
                hidden=bool(fact and fact.hidden),
                shared_login=bool(fact and fact.shared_login),
            )
        )
    return PortalClients(clients=rows)


@router.put(
    "/v1/cases/{case_id}/portal/clients/{client_id}",
    dependencies=[SMALL_BODY],
    responses=responses(404),
)
def set_portal_visibility(
    case_id: str,
    client_id: str,
    body: PortalVisibility,
    accessor: Editor,
    deps: Deps,
) -> PortalVisibilityState:
    """Hide this case from a client's portal, or show it again:
    `{"hidden": true|false}`. The client must be a debtor on the case."""
    hidden = body.hidden
    if hidden is None:
        raise FieldValidationError({"hidden": "Must be true or false."})
    action = "portal.hide" if hidden else "portal.show"
    _visible_case(deps, case_id, accessor, action=action)
    debtors = _debtors(deps).list_for_case(case_id)
    if not any(d.client_id == client_id for d in debtors):
        raise NotFoundError("client not found on this case")
    portal_access_store(deps).set_hidden(case_id, client_id, hidden=hidden)
    _record_case(deps, accessor, case_id, client_id, action)
    return PortalVisibilityState(client_id=client_id, hidden=hidden)


@router.put(
    "/v1/cases/{case_id}/portal/shared-login",
    dependencies=[SMALL_BODY],
    responses=responses(404, 409),
)
def share_portal_login(
    case_id: str, body: SharedLoginChoice, accessor: Editor, deps: Deps
) -> SharedLogin:
    """One debtor's login answers for both on a joint case:
    `{"clientId": …}`. 409 unless that client is a filing debtor with live
    access and the other debtor's client has none of their own."""
    client_id = body.client_id
    if not client_id:
        raise FieldValidationError({"clientId": "Choose the client whose login."})
    _visible_case(deps, case_id, accessor, action="portal.share")
    debtors = _debtors(deps).list_for_case(case_id)
    store = portal_access_store(deps)
    access = {
        d.client_id: store.get(accessor.firm_id, d.client_id)
        for d in debtors
        if d.client_id is not None
    }
    refusal = shared_login_refusal(client_id, debtors, access)
    if refusal is not None:
        raise ConflictError(refusal)
    store.set_shared_login(case_id, client_id)
    _record_case(deps, accessor, case_id, client_id, "portal.share", roles=CLIENT_ROLES)
    return SharedLogin(client_id=client_id, shared_login=True)


@router.delete(
    "/v1/cases/{case_id}/portal/shared-login",
    status_code=204,
    responses=responses(404),
)
def unshare_portal_login(case_id: str, accessor: Editor, deps: Deps) -> None:
    """End the case's shared login. 404 when there is none."""
    _visible_case(deps, case_id, accessor, action="portal.unshare")
    store = portal_access_store(deps)
    sharer = next((f for f in store.case_facts(case_id) if f.shared_login), None)
    if sharer is None:
        raise NotFoundError("this case has no shared login")
    store.set_shared_login(case_id, None)
    _record_case(
        deps, accessor, case_id, sharer.client_id, "portal.unshare", roles=CLIENT_ROLES
    )
