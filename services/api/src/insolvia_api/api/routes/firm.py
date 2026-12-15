"""A firm's own staff list, and who may change it.

The administration surface for the tenancy model in core/firms.py. Every route
here is scoped to the CALLER'S firm — there is no path parameter naming a firm,
anywhere, and that is the design rather than a convenience. A firm id in a URL
is a value somebody will eventually pass a different one to; taking it from the
resolved accessor means the question "may I administer this firm" has exactly
one answer and it was already decided.

## Two audiences, two representations

`GET /v1/firm/directory` is for EVERY member of the firm: subject, display name,
role. A case carries `createdBy` as a Cognito subject and an assignment is a
list of subjects, so without it a case list reads "opened by
00000000-0000-4000-8000-…". It is gated on the CASES feature rather than on
firm administration, because that is what it is for.

`GET /v1/firm/users` is for administrators: the whole record, including email,
permissions and status. Gated on `firm_administration`.

Splitting them is not politeness. Folding the directory into the admin list
would mean either handing every paralegal their colleagues' permission maps, or
having no way to render a name — and the first is the one that would actually
have happened, because it is the smaller diff.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.errors import ConflictError, NotFoundError
from insolvia_core.firms import (
    ADD_EDIT,
    CASES,
    FIRM_ADMINISTRATION,
    VIEW_ONLY,
    FirmUser,
    apply_firm_changes,
    apply_user_changes,
    create_firm_user,
    firm_summary_json,
    firm_user_json,
    firm_user_summary_json,
    parse_firm_update,
    parse_firm_user_creation,
    parse_firm_user_update,
    would_leave_no_admin,
)
from insolvia_core.ports import FirmStore, UserDirectory

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import firm as wire

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["firm"])

# A firm user record is a handful of short fields plus a five-entry permission
# map. Anything larger is a mistake or an attack.
MAX_BODY = Depends(max_body(16 * 1024))

AdminReader = Annotated[Accessor, Depends(permitted(FIRM_ADMINISTRATION, VIEW_ONLY))]
AdminEditor = Annotated[Accessor, Depends(permitted(FIRM_ADMINISTRATION, ADD_EDIT))]
CaseReader = Annotated[Accessor, Depends(permitted(CASES, VIEW_ONLY))]


def _firm_store(deps: ApiDependencies) -> FirmStore:
    if deps.firm_store is None:
        raise RuntimeError("firm store is not composed")
    return deps.firm_store


def _user_directory(deps: ApiDependencies) -> UserDirectory:
    """The identity provider, or a loud failure.

    Separate from `_firm_store` so the READ routes work without it. Only
    creating a user needs the pool, and a deployment missing it should fail on
    that one endpoint rather than take the staff list down with it.
    """
    if deps.user_directory is None:
        raise RuntimeError("user directory is not composed")
    return deps.user_directory


@router.get("/v1/firm")
def read_firm(accessor: AdminReader) -> wire.Firm:
    """The firm's own record, for the firm's own administrators (#217).

    The tenant-facing shape — `firm_summary_json` owns why the provenance
    fields the admin portal sees (`createdBy`, `createdByEmail`) are not in
    it. The name here is the same row `/v1/me` reads, so what this returns is
    what every member's header already shows.
    """
    return wire.Firm.model_validate(firm_summary_json(accessor.firm))


@router.patch("/v1/firm", dependencies=[MAX_BODY], responses=responses(404))
def update_firm(body: wire.FirmUpdate, accessor: AdminEditor, deps: Deps) -> wire.Firm:
    """Rename the firm. Name only, and the omission is load-bearing:

    `status` is refused by `parse_firm_update` (same "no supported fields"
    branch as an empty body) because suspend/reactivate belongs to the admin
    service — a firm suspending ITSELF is a lockout with no self-service
    recovery, since self-signup is off and accessor resolution refuses every
    member of a suspended firm, this route's caller included.

    The new name reaches every member on their next `/v1/me` — it is the same
    row — so there is no cache to invalidate and nothing else to write.
    """
    store = _firm_store(deps)
    changes = parse_firm_update(body.model_dump(by_alias=True, exclude_unset=True))

    updated = apply_firm_changes(accessor.firm, changes)
    written = store.update_firm(updated)
    if written is None:
        # The firm vanished between resolving the accessor and writing —
        # update_firm refuses to resurrect a deleted row.
        raise NotFoundError("firm not found")

    logger.info("firm updated")
    return wire.Firm.model_validate(firm_summary_json(written))


@router.get("/v1/firm/directory")
def firm_directory(accessor: CaseReader, deps: Deps) -> wire.FirmDirectory:
    """Everyone in the caller's firm, as names rather than records.

    Three fields per person — see the module docstring, and
    core/firms.firm_user_summary_json for what is deliberately not here.

    Disabled colleagues are INCLUDED, and that is not an oversight: a case
    opened by somebody who has since left still says `createdBy: <their
    subject>`, and dropping them from the directory would turn that into an
    unresolvable id. The client is rendering history, not offering a picker.
    """
    people = _firm_store(deps).list_users(accessor.firm_id)
    return wire.FirmDirectory(
        people=[
            wire.Colleague.model_validate(firm_user_summary_json(p)) for p in people
        ]
    )


@router.get("/v1/firm/users")
def list_firm_users(accessor: AdminReader, deps: Deps) -> wire.FirmUsers:
    users = _firm_store(deps).list_users(accessor.firm_id)
    return wire.FirmUsers(
        users=[wire.FirmUser.model_validate(firm_user_json(user)) for user in users]
    )


@router.post(
    "/v1/firm/users",
    status_code=201,
    dependencies=[MAX_BODY],
    responses=responses(409),
)
def add_firm_user(
    body: wire.FirmUserCreation, accessor: AdminEditor, deps: Deps
) -> wire.FirmUser:
    """Add a colleague: create their pool account, then their firm-user row.

    THE ORDER IS NOT ARBITRARY. Cognito first, because the subject it returns
    is half the key of the row — there is nothing to write until it exists.

    The cost of that order is the failure in the middle: the account is created
    and the row write fails. What that leaves is a pool user in no firm, which
    is a state the system already handles (`/v1/me` reports no firm, everything
    else answers 403) and which a retry of this same request resolves —
    Cognito answers 409 for the address, the admin sees "already has an
    account", and support can attach the row. The other order has no such
    story: a firm-user row keyed on a subject that does not exist is invisible
    to everyone and repairs nothing.

    The invitation email is Cognito's, and no password is generated, returned
    or logged anywhere in this service.
    """
    store = _firm_store(deps)
    draft = parse_firm_user_creation(body.model_dump(by_alias=True, exclude_unset=True))

    subject = _user_directory(deps).create_user(draft.email)
    user = create_firm_user(draft, firm_id=accessor.firm_id, subject=subject)
    store.add_user(user)

    # GLBA and then some: no email, no subject, no display name. That a user
    # was added to SOME firm is all a request log needs.
    logger.info("firm user added")
    return wire.FirmUser.model_validate(firm_user_json(user))


@router.patch(
    "/v1/firm/users/{subject}",
    dependencies=[MAX_BODY],
    responses=responses(404, 409),
)
def update_firm_user(
    subject: str, body: wire.FirmUserUpdate, accessor: AdminEditor, deps: Deps
) -> wire.FirmUser:
    """Change a colleague's role, admin flag, access scope, permissions or status.

    Firm-scoped by key, so an admin of one firm cannot reach a user of another
    by knowing their subject — and gets the same 404 as for a subject that does
    not exist.
    """
    store = _firm_store(deps)
    changes = parse_firm_user_update(body.model_dump(by_alias=True, exclude_unset=True))

    existing = store.get_user(accessor.firm_id, subject)
    if existing is None:
        raise NotFoundError("firm user not found")

    updated = apply_user_changes(existing, changes)
    _refuse_if_last_admin(store, accessor.firm_id, changed=updated)

    written = store.update_user(updated)
    if written is None:
        # Removed between the read and the write. Same 404 as a foreign
        # subject, rather than resurrecting the row.
        raise NotFoundError("firm user not found")

    logger.info("firm user updated")
    return wire.FirmUser.model_validate(firm_user_json(written))


@router.delete(
    "/v1/firm/users/{subject}", status_code=204, responses=responses(404, 409)
)
def remove_firm_user(subject: str, accessor: AdminEditor, deps: Deps) -> None:
    """Remove a colleague from the firm.

    REMOVES THE MEMBERSHIP, NOT THE PERSON. The Cognito account survives — this
    service holds no AdminDeleteUser and wants none — so what the removed user
    gets is a working sign-in and a 403 everywhere, which is the same state as
    somebody who has not been added yet. That is deliberate: deleting an
    identity is not reversible and is not a firm admin's call to make.

    Their case ASSIGNMENTS survive too, in the case table, and are cleaned up
    by unassigning them from the matters they were on. Nothing here reaches
    across into that table — see FirmStore.remove_user for why one store does
    not clean up another's rows.

    Disabling is usually what a firm actually wants (`PATCH … {"status":
    "disabled"}`), because it keeps the record and the history. Removal is for
    a row created by mistake.
    """
    store = _firm_store(deps)

    _refuse_if_last_admin(store, accessor.firm_id, removed=subject)

    if not store.remove_user(accessor.firm_id, subject):
        raise NotFoundError("firm user not found")

    logger.info("firm user removed")


def _refuse_if_last_admin(
    store: FirmStore,
    firm_id: str,
    *,
    changed: FirmUser | None = None,
    removed: str | None = None,
) -> None:
    """Refuse an edit that would leave the firm with no active administrator.

    THE ONE IRRECOVERABLE MISTAKE available here. Self-signup is disabled on
    the pool, so a firm with no active admin cannot appoint one — nobody inside
    it can fix it, and it becomes a hand-run script against production data.

    409 rather than 403: the caller has the permission, and it is the firm's
    STATE that does not admit the request. A 403 would read as "you may not
    administer this firm", which is exactly wrong for the person who currently
    is the only one who may.
    """
    everyone = store.list_users(firm_id)
    if would_leave_no_admin(everyone, changed=changed, removed=removed):
        raise ConflictError(
            "a firm must keep at least one active administrator; "
            "appoint another before changing this one"
        )
