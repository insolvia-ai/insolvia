from __future__ import annotations

import logging

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.auth import Principal
from insolvia_core.errors import NotFoundError
from insolvia_core.firms import (
    FEATURES,
    apply_user_changes,
    full_name,
    letterhead_item,
    parse_self_update,
    permission_for,
    signature_block_item,
)

from insolvia_api.api.auth import MaybeMember, Member, StaffPrincipal
from insolvia_api.api.dependencies import Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas.firm import Letterhead, SignatureBlock
from insolvia_api.api.schemas.me import Me, MeFirm, MeUpdate

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["me"])


def _me(principal: Principal, accessor: Accessor | None) -> Me:
    """The one shape /v1/me answers with, for both the read and the write.

    PATCH returning the same body as GET is deliberate: the client's follow-up
    to "my name changed" is re-rendering the same screen state a fresh GET
    would produce, so handing it back saves the round trip and keeps one
    model honest for both.
    """
    me = Me(
        subject=principal.subject,
        username=principal.username,
        client_id=principal.client_id,
        scopes=list(principal.scopes),
        expires_at=principal.expires_at,
    )
    if accessor is None:
        return me
    firm, user = accessor.firm, accessor.user
    return me.model_copy(
        update={
            "firm": MeFirm(
                id=firm.id,
                name=firm.name,
                role=user.role,
                first_name=user.first_name,
                last_name=user.last_name,
                display_name=full_name(user),
                is_admin=user.is_admin,
                access_all_cases=user.access_all_cases,
                permissions={
                    feature: permission_for(user, feature) for feature in FEATURES
                },
                # Here, on the ONE route every member may read, because the
                # create form and the petition screen are case work and
                # `/v1/firm` is administration.
                default_court=firm.default_court.court if firm.default_court else None,
                default_division=(
                    firm.default_court.division if firm.default_court else None
                ),
                default_chapter=firm.default_chapter,
                letterhead=(
                    Letterhead.model_validate(letterhead_item(firm.letterhead))
                    if firm.letterhead is not None
                    else None
                ),
                signature_block=(
                    SignatureBlock.model_validate(
                        signature_block_item(user.signature_block)
                    )
                    if user.signature_block is not None
                    else None
                ),
            )
        }
    )


@router.get("/v1/me")
def read_me(principal: StaffPrincipal, accessor: MaybeMember) -> Me:
    """The signed-in caller's identity (issue #79 / 7.4).

    The first authenticated endpoint, and the app's "is my token still good?"
    probe.

    Everything in the body comes from claims this request's token already
    proved. **There is no call to Cognito** — no GetUser, no AWS call at all.
    A round trip per request would add latency and a Cognito dependency to
    read data the signed token already carries.

    No email, on purpose. The pool uses `username_attributes = ["email"]`, so
    an access token's `username` is a Cognito-generated UUID and the address
    appears in no access-token claim. The app shows the email from the ID
    token it already holds; this endpoint answers "who does the API think you
    are", which is `sub`.

    `username` is that UUID, not an address — it is returned for support and
    correlation, and clients must not display it as one.

    ## The `firm` block, and why it is optional

    THE ONE ROUTE THAT RESOLVES THE ACCESSOR WITHOUT REQUIRING ONE. Everywhere
    else, a signed-in caller with no firm is a 403; here it is an ANSWER —
    `firm` is simply absent. That is what makes "signed in but not provisioned"
    a state the client can render, instead of an error screen with nothing on
    it. It is also the reason `MaybeMember` is a separate dependency from
    `StaffPrincipal` at all (see api/auth.py).

    `permissions` is the EFFECTIVE map, not the stored one — the opposite
    choice from core/firms.firm_user_json, and deliberately. That response is
    an admin looking at somebody's record, where the stored value and the admin
    override are two different facts they need to see apart. This one is a
    client asking "what may I do", and the honest answer to that is what the
    server will actually allow: an admin's row says `firm_administration:
    hidden` and they can nonetheless manage users. A client rendering the
    stored map would hide the button and then be surprised the endpoint works.
    """
    return _me(principal, accessor)


@router.patch(
    "/v1/me",
    # The whole writable surface is two names and a signature block. 4 KiB
    # is still generous, and a body that is not that is refused unread.
    dependencies=[Depends(max_body(4 * 1024))],
    responses=responses(404),
)
def update_me(
    body: MeUpdate, principal: StaffPrincipal, accessor: Member, deps: Deps
) -> Me:
    """Correct your own name (issue #216 / 11.16).

    Your name only — core/firms.parse_self_update owns why nothing else on
    the row is self-service. No `permitted` gate, and that is the point of the
    route: the permission axes govern what an admin may do to OTHERS, and
    before this existed a paralegal who mistyped their name at invite time had
    to ask an admin to fix it. `Member` is still the gate that
    matters — no active membership in an active firm, no row to rename, 403.

    IT IS ALSO WHAT THE CLIENT'S FIRST-RUN PROMPT WRITES TO. A row whose halves
    were derived from a pre-split display name can have an empty surname, and
    that is the state the app blocks on; this route is the only way out of it,
    which is why it takes either half alone rather than demanding both.

    The write goes to the firm-user row alone. Cognito holds no display name
    for this pool, so there is no second system to fall out of sync with —
    unlike email, which is exactly such a fact and stays read-only.
    """
    store = deps.firm_store
    if store is None:
        raise RuntimeError("firm store is not composed")
    changes = parse_self_update(body.model_dump(by_alias=True, exclude_unset=True))

    written = store.update_user(apply_user_changes(accessor.user, changes))
    if written is None:
        # Removed from the firm between resolving the accessor and writing.
        # The next request will 403; this one reports the row it did not find.
        raise NotFoundError("firm user not found")

    # GLBA posture as everywhere in this file's neighbours: no name, no
    # subject — that somebody renamed themselves is all a log needs.
    logger.info("self name updated")
    return _me(principal, Accessor(firm=accessor.firm, user=written))
