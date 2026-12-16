"""Portal access, keyed to the firm's client record (ADR 0023 § 2026-10-25, #489).

A debtor using the client portal is a THIRD principal class, beside a firm
user (ADR 0009) and an Insolvia staff member (ADR 0011). Their identity is a
Cognito account in the firm pool, signed in through the portal's own app
client (the PORTAL LOGIN); what they may reach is decided HERE, by rows in
our own store, never by a claim.

## What is stored

ONE PORTAL-ACCESS ROW PER CLIENT PER FIRM (`portal_access`, keyed
`(firm_id, client_id)`): the login's `subject`, the email it was invited
with, `status`, who invited, and timestamps. No display name and no roles:
the name is the client record's, the roles are the case's debtors'. Within a
firm it is one to one in both directions — re-inviting or revoking rewrites
the row and never adds one, and at most one LIVE row per subject per firm
(a partial unique index). It is indexed by subject, which is how a portal
token finds its firm.

TWO PER-CASE FACTS (`portal_case_access`, keyed `(case_id, client_id)`):
  - HIDDEN: case X is switched off for client C. Absent means shown.
  - SHARED LOGIN: on joint case X, C's access also answers for the other
    filing role — the other debtor's client has no live access of their own.

There is no per-case list of who has portal access: a case reaches a client
through its debtors' `client_id` (ADR 0022), so "one client per role per
case" is the debtor rows' rule, not this module's.

## How a portal request is resolved

The subject's LIVE rows across firms (revoked ones are ignored, so a revoked
row never turns a request into a 500): none is a 403; one is re-read by
primary key and its firm checked; more than one cannot happen until #491
(the second-firm invitation stays refused) and is a 403, never a guess.
Then a case under `/v1/portal/cases/<case_id>/` passes `case_roles` and the
firm check, or it is a 404.

Pure: no psycopg, no Flask. The shapes live here so both stores agree.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from typing import Final

from insolvia_core.cases import STATUSES as CASE_STATUSES
from insolvia_core.debtors import Debtor
from insolvia_core.errors import ConflictError, ValidationError
from insolvia_core.fields import timestamp
from insolvia_core.firm_clients import FirmClient

# The filing roles a portal login may answer for. `non_filing_spouse` is a
# filing role (core/debtors.FILING_ROLES) and deliberately NOT here: ADR 0023
# gives a non-filing spouse no login in v1 — their income is asked of a debtor.
DEBTOR_1: Final = "debtor_1"
DEBTOR_2: Final = "debtor_2"
CLIENT_ROLES: Final = (DEBTOR_1, DEBTOR_2)

INVITED: Final = "invited"
ACTIVE: Final = "active"
REVOKED: Final = "revoked"
STATUSES: Final = (INVITED, ACTIVE, REVOKED)
# A LIVE access admits its holder. `invited` counts: the person has been sent
# a way in and has not yet used it.
LIVE: Final = (INVITED, ACTIVE)


@dataclass(frozen=True)
class PortalAccess:
    """One client's portal login in one firm. `email` is the address the
    login was invited with, lowercased — the client record's email may move
    on afterwards, and the login does not follow it (revoke and re-invite)."""

    firm_id: str
    client_id: str
    subject: str
    email: str
    status: str
    invited_by: str
    created_at: str
    updated_at: str

    @property
    def live(self) -> bool:
        return self.status in LIVE


@dataclass(frozen=True)
class PortalCaseFacts:
    """A client's two per-case facts. Both false is the same as no row."""

    case_id: str
    client_id: str
    hidden: bool = False
    shared_login: bool = False


# ── Invitation ──────────────────────────────────────────────────────


def invitation_email(client: FirmClient, *, has_case: bool) -> str:
    """The address an invitation goes to — the client record's — or the
    refusal. 400 for what the firm can fix on the record (no email, no
    case); 409 for a client whose state does not admit one."""
    if client.merged_into is not None or client.status != "active":
        raise ConflictError("an archived client cannot be invited to the portal")
    if not client.email or not client.email.strip():
        raise ValidationError(
            "add an email address to this client before inviting them"
        )
    if not has_case:
        raise ValidationError("this client has no case to invite them to yet")
    return client.email.strip().lower()


def create_access(
    *, firm_id: str, client_id: str, subject: str, email: str, invited_by: str
) -> PortalAccess:
    now = timestamp()
    return PortalAccess(
        firm_id=firm_id,
        client_id=client_id,
        subject=subject,
        email=email.lower(),
        status=INVITED,
        invited_by=invited_by,
        created_at=now,
        updated_at=now,
    )


def refuse_reinvite(previous: PortalAccess | None) -> None:
    """A client whose access is still live is re-sent, never re-invited."""
    if previous is not None and previous.live:
        raise ConflictError(
            "this client already has portal access; re-send the invitation or "
            "revoke it first"
        )


def login_for_existing_account(client_id: str, known: Iterable[PortalAccess]) -> str:
    """The subject to reuse when Cognito already knows the address.

    `known` is THIS firm's rows invited with that address. One of this
    client's own (a re-invite after a revoke) reuses its login; a live one of
    another client is a 409 (one live access per login per firm); a revoked
    one of another client may be reused. No row at all is a login this firm
    does not know — a colleague's staff account or another firm's client
    (until #491) — and is a 409, never a guess."""
    rows = tuple(known)
    for row in rows:
        if row.client_id != client_id and row.live:
            raise ConflictError(
                "that email address already has portal access as another of "
                "your firm's clients"
            )
    if not rows:
        raise ConflictError(
            "that email address already has an Insolvia account that is not "
            "one of your firm's clients"
        )
    own = [row for row in rows if row.client_id == client_id]
    return (own or list(rows))[0].subject


def activate(access: PortalAccess) -> PortalAccess:
    """`invited -> active`, on the client's first successful portal request.
    Anything else is returned unchanged."""
    if access.status != INVITED:
        return access
    return replace(access, status=ACTIVE, updated_at=timestamp())


def resent(access: PortalAccess) -> PortalAccess:
    if access.status != INVITED:
        raise ConflictError(
            "only an invitation that has not been used yet can be re-sent"
        )
    return replace(access, updated_at=timestamp())


def revoke(access: PortalAccess) -> PortalAccess:
    if access.status == REVOKED:
        raise ConflictError("that client's access has already been revoked")
    return replace(access, status=REVOKED, updated_at=timestamp())


# ── The per-case rule ───────────────────────────────────────────────


def other_role(role: str) -> str:
    return DEBTOR_2 if role == DEBTOR_1 else DEBTOR_1


def case_roles(
    client_id: str, debtors: Iterable[Debtor], facts: PortalCaseFacts | None
) -> tuple[str, ...]:
    """The filing roles `client_id` answers for on a case, or () when the
    case is not theirs to reach: their debtor's role, plus the other role
    where a shared-login fact exists — and nothing when the case is hidden
    for them. Canonical order."""
    if facts is not None and facts.hidden:
        return ()
    own = {
        debtor.filing_role
        for debtor in debtors
        if debtor.client_id == client_id and debtor.filing_role in CLIENT_ROLES
    }
    if not own:
        return ()
    if facts is not None and facts.shared_login:
        return CLIENT_ROLES
    return tuple(role for role in CLIENT_ROLES if role in own)


def shared_login_refusal(
    client_id: str,
    debtors: Iterable[Debtor],
    access: Mapping[str, PortalAccess | None],
) -> str | None:
    """Why `client_id` may not answer for both debtors on this case, or None.

    `access` maps each debtor client on the case to their portal row. The
    named client must be a filing debtor with live access; the other filing
    debtor's client must have none of their own."""
    filing = [d for d in debtors if d.filing_role in CLIENT_ROLES]
    mine = [d for d in filing if d.client_id == client_id]
    if not mine:
        return "that client is not a debtor on this case"
    own = access.get(client_id)
    if own is None or not own.live:
        return "that client has no portal access to share"
    others = [d for d in filing if d.client_id != client_id]
    if not others:
        return "a shared login needs a joint case"
    for debtor in others:
        theirs = access.get(debtor.client_id or "")
        if theirs is not None and theirs.live:
            return "the other debtor has portal access of their own"
    return None


# ── Item shape ──────────────────────────────────────────────────────


def access_item(access: PortalAccess) -> dict[str, object]:
    """The stored row's jsonb, shared by both stores."""
    return {
        "firmId": access.firm_id,
        "clientId": access.client_id,
        "subject": access.subject,
        "email": access.email,
        "status": access.status,
        "invitedBy": access.invited_by,
        "createdAt": access.created_at,
        "updatedAt": access.updated_at,
    }


def access_from_item(item: Mapping[str, object]) -> PortalAccess:
    """Inverse of `access_item`. Raises ValidationError on a row this module
    did not write, rather than half-populating one."""
    try:
        status = str(item["status"])
        if status not in STATUSES:
            raise ValueError(f"unknown status {status!r}")
        return PortalAccess(
            firm_id=str(item["firmId"]),
            client_id=str(item["clientId"]),
            subject=str(item["subject"]),
            email=str(item["email"]),
            status=status,
            invited_by=str(item["invitedBy"]),
            created_at=str(item["createdAt"]),
            updated_at=str(item["updatedAt"]),
        )
    except (KeyError, ValueError) as error:
        raise ValidationError(f"stored portal access is malformed: {error}") from error


# ── Representations ─────────────────────────────────────────────────


def client_display_name(client: FirmClient) -> str:
    """The client record's CURRENT name — what staff see beside a client's
    answers, and what the portal greets them with (never the token's)."""
    parts = (client.name.given, client.name.middle, client.name.surname)
    name = " ".join(part for part in parts if part)
    if client.name.suffix:
        name = f"{name} {client.name.suffix}" if name else client.name.suffix
    return name


def access_json(access: PortalAccess | None) -> dict[str, object] | None:
    """What a FIRM USER sees of a client's portal login."""
    if access is None:
        return None
    return {
        "subject": access.subject,
        "email": access.email,
        "status": access.status,
        "invitedBy": access.invited_by,
        "createdAt": access.created_at,
        "updatedAt": access.updated_at,
    }


# ── The case's public status (ADR 0023 decision 4) ──────────────────


@dataclass(frozen=True)
class CasePublicStatus:
    """What a CLIENT may read of their case record: its chapter and its
    stage — and nothing else.

    A PROJECTION, not a `Case`. ADR 0023 decision 4 lets a client read "the
    case's public status (chapter, stage)" and never the confirmed case
    record, and that is enforced by construction: the store method that
    produces this (`CaseStore.public_status`) takes the `ClientAccessor`,
    reads only these attributes, and returns this type — so there is no
    `Case` in a portal route's hands to leak a district, a date or a pin
    from, however a later route is written.

    `stage` is the case's lifecycle status (`cases.STATUSES`: `intake`
    through `closed`) — the coarse, firm-facing state, not the case
    overview's computed spine, which reads schedules, documents and the
    review queue a client may not see.
    """

    chapter: int
    stage: str


# The case META item's attributes the projection may read. Only these
# reach the projection, so the rest of the row never reaches a portal
# response.
# `deletedAt` is read only to refuse: a deleted case (#355) has no status to
# show anyone, its client included.
PUBLIC_STATUS_ATTRIBUTES: Final = ("firmId", "chapter", "status", "deletedAt")


def public_status_from_case_item(
    item: Mapping[str, object], *, firm_id: str
) -> CasePublicStatus | None:
    """The projection, from a stored case item (`cases.case_item`'s shape).

    `None` unless the item belongs to `firm_id` — the portal access's firm —
    so a case id from another firm answers "no case" rather than another
    firm's chapter. Raises ValidationError on a row this domain did not write, as
    `cases.case_from_item` does.
    """
    if item.get("firmId") != firm_id or item.get("deletedAt") is not None:
        return None
    chapter = item.get("chapter")
    stage = item.get("status")
    if isinstance(chapter, bool) or not isinstance(chapter, (int, str)):
        raise ValidationError(f"stored case item is malformed: chapter is {chapter!r}")
    if not isinstance(stage, str) or stage not in CASE_STATUSES:
        raise ValidationError(f"stored case item is malformed: status is {stage!r}")
    try:
        return CasePublicStatus(chapter=int(chapter), stage=stage)
    except ValueError as error:
        raise ValidationError(f"stored case item is malformed: {error}") from error


def public_status_json(status: CasePublicStatus) -> dict[str, object]:
    """A portal case's `status` block."""
    return {"chapter": status.chapter, "stage": status.stage}
