"""Cross-tenant firm administration (#212) — the provisioning surface #178
asked for instead of a shell script.

FIRM IDS APPEAR IN THESE URLS, which ADR 0009 forbade the tenant API — and
ADR 0011 records why the rule does not transfer: that rule's threat model was
a FIRM USER naming somebody else's firm, where the id would be a scope claim
the caller chose. A staff principal is cross-tenant by definition;
authorization here is "is this a verified Workspace identity" (settled in
the `Staff` dependency before any handler runs), the firm id is the OBJECT of the
operation rather than a scope, and every mutation writes an audit row naming
the id it acted on.

EVERY MUTATION AUDITS — that is #178's hard requirement ("record who
provisioned what"), and the write happens after the mutation succeeds: the
audit table records what HAPPENED, and the firm item itself is the record of
what exists. A failed mutation raises before reaching the audit call, and the
error path is the log line, not a row.
"""

from __future__ import annotations

from fastapi import APIRouter
from insolvia_core.errors import FieldValidationError, NotFoundError
from insolvia_core.firms import (
    FIRM_STATUSES,
    create_firm,
    create_firm_user,
    firm_json,
    firm_user_json,
    parse_firm_creation,
    parse_firm_user_creation,
    set_firm_status,
)

from insolvia_admin.api.auth import Staff
from insolvia_admin.api.dependencies import Deps
from insolvia_admin.api.errors import responses
from insolvia_admin.api.routing import WireRoute
from insolvia_admin.api.schemas import firms as wire
from insolvia_admin.core.audit import record_event

router = APIRouter(route_class=WireRoute, tags=["firms"])


@router.post("/v1/firms", status_code=201, responses=responses(409))
def provision_firm(
    body: wire.FirmProvision, deps: Deps, staff: Staff
) -> wire.Provisioned:
    """Provision a firm and its first administrator — #178's whole subject.

    `admin.displayName` is still accepted in place of the pair, for one
    release — `parse_firm_user_creation` owns that transition arm and the
    reason it exists. The keys are forwarded rather than filtered so the arm
    stays reachable; this route does not need to know which spelling arrived.

    The first administrator is an ADMIN BY CONSTRUCTION, not by request:
    `isAdmin` is forced true whatever the body says, because a firm whose
    first user cannot administer it is bricked at birth (the API refuses the
    edit that would fix it — ADR 0009's last-admin rule — and self-signup is
    off). Role defaults to attorney and is accepted from the body; the
    permission axes beyond that are the firm's own business later.

    ORDER: pool account first, then rows, then audit — the same recovery
    story as the tenant API's invite route. A duplicate address dies as a 409
    before any row exists; a row failure strands only a pool account, which
    is a handled state everywhere (no accessor resolves for it).
    """
    payload = body.model_dump(by_alias=True, exclude_unset=True)
    firm_draft = parse_firm_creation(payload)

    if body.admin is None:
        raise FieldValidationError(
            {
                "admin": (
                    "A firm needs its first administrator: "
                    "{email, firstName, lastName}."
                )
            }
        )
    admin_payload = body.admin.model_dump(by_alias=True, exclude_unset=True)
    admin_draft = parse_firm_user_creation(
        {
            "email": admin_payload.get("email"),
            # All three name keys are forwarded and the PARSER decides. It
            # prefers the explicit pair and falls back to the legacy single
            # name; deciding here instead would put that precedence in two
            # places, and this one would be the one nobody updates when the
            # transition arm is deleted.
            **{
                key: admin_payload[key]
                for key in ("firstName", "lastName", "displayName")
                if key in admin_payload
            },
            "role": admin_payload.get("role", "attorney"),
            "isAdmin": True,
        }
    )

    subject = deps.user_directory.create_user(admin_draft.email)

    firm = create_firm(
        firm_draft,
        created_by=staff.subject,
        created_by_email=staff.email,
    )
    deps.firm_store.create_firm(firm)

    admin_user = create_firm_user(admin_draft, firm_id=firm.id, subject=subject)
    deps.firm_store.add_user(admin_user)

    deps.audit_log.record(
        record_event(
            firm_id=firm.id,
            action="firm.provision",
            principal=staff.subject,
            principal_email=staff.email,
            detail=f"{firm.name} · first administrator {admin_user.email}",
        )
    )

    return wire.Provisioned(
        firm=wire.Firm.model_validate(firm_json(firm)),
        admin=wire.FirmUser.model_validate(firm_user_json(admin_user)),
    )


@router.get("/v1/firms")
def list_firms(deps: Deps, staff: Staff) -> wire.Firms:
    """Every firm, with a seat count. The count is len(list_users) per firm —
    honest about its price at tens-of-firms scale, and the revisit trigger
    lives on the FirmStore.list_firms port, not here."""
    store = deps.firm_store
    return wire.Firms(
        firms=[
            wire.FirmSummary.model_validate(
                {**firm_json(firm), "userCount": len(store.list_users(firm.id))}
            )
            for firm in store.list_firms()
        ]
    )


@router.get("/v1/firms/{firm_id}", responses=responses(404))
def get_firm(firm_id: str, deps: Deps, staff: Staff) -> wire.FirmSummary:
    firm = deps.firm_store.get_firm(firm_id)
    if firm is None:
        raise NotFoundError("no such firm")
    return wire.FirmSummary.model_validate(
        {**firm_json(firm), "userCount": len(deps.firm_store.list_users(firm.id))}
    )


@router.patch("/v1/firms/{firm_id}", responses=responses(404))
def update_firm_status(
    firm_id: str, body: wire.FirmStatusUpdate, deps: Deps, staff: Staff
) -> wire.Firm:
    """Suspend or reactivate. `status` is the ONLY writable field here — the
    firm's name belongs to the firm's own admins (issue #217), and keeping
    this route single-purpose is what keeps its audit row unambiguous.

    Enforcement is immediate and free: the tenant API re-reads the firm on
    every authenticated request precisely so a suspended firm is actually
    suspended (ADR 0009), so there is no cache to bust and no propagation to
    wait out.
    """
    status = body.status
    if status is None or status not in FIRM_STATUSES:
        raise FieldValidationError(
            {"status": "Status must be one of " + ", ".join(FIRM_STATUSES) + "."}
        )

    store = deps.firm_store
    firm = store.get_firm(firm_id)
    if firm is None:
        raise NotFoundError("no such firm")

    updated = store.update_firm(set_firm_status(firm, status))
    if updated is None:
        # Deleted between the read and the write; the same 404 an unknown id
        # gets, and update_firm's condition is what stopped a resurrection.
        raise NotFoundError("no such firm")

    deps.audit_log.record(
        record_event(
            firm_id=firm.id,
            action="firm.suspend" if status == "suspended" else "firm.reactivate",
            principal=staff.subject,
            principal_email=staff.email,
        )
    )

    return wire.Firm.model_validate(firm_json(updated))


@router.get("/v1/firms/{firm_id}/users", responses=responses(404))
def list_firm_users(firm_id: str, deps: Deps, staff: Staff) -> wire.FirmUsers:
    """A firm's staff list, admin-shaped (the full firm_user_json — this
    caller administers firms, which is exactly the reader that JSON's
    docstring admits)."""
    store = deps.firm_store
    if store.get_firm(firm_id) is None:
        raise NotFoundError("no such firm")
    return wire.FirmUsers(
        users=[
            wire.FirmUser.model_validate(firm_user_json(user))
            for user in store.list_users(firm_id)
        ]
    )


@router.post(
    "/v1/firms/{firm_id}/users/{subject}/resend-invite",
    status_code=204,
    responses=responses(404, 409),
)
def resend_invite(firm_id: str, subject: str, deps: Deps, staff: Staff) -> None:
    """Re-send a stranded invitation with a fresh temporary password.

    The user is resolved FIRM-SCOPED (get_user, both halves of the key), so a
    subject from another firm answers the same 404 an unknown one does —
    cross-tenant reach is this service's job, but every read still names the
    firm it believes it is touching.

    409 for a user who has already signed in: Cognito refuses RESEND for
    CONFIRMED accounts, and the forgot-password flow is that user's way back
    in. The port's docstring owns the mapping.
    """
    store = deps.firm_store
    if store.get_firm(firm_id) is None:
        raise NotFoundError("no such firm")
    user = store.get_user(firm_id, subject)
    if user is None:
        raise NotFoundError("no such user in that firm")

    deps.user_directory.resend_invite(user.email)

    deps.audit_log.record(
        record_event(
            firm_id=firm_id,
            action="invite.resend",
            principal=staff.subject,
            principal_email=staff.email,
            detail=user.email,
        )
    )
