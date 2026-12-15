"""Firms, the people in them, and what each of them may do.

The tenancy layer. Until this module existed a case belonged to one human
being — `case.owner_principal` was a Cognito `sub` — so two people at one firm
could not work the same matter, and a colleague opening a case got a 404. For
a bankruptcy practice that is not a limitation, it is a non-starter, and the
business plan has been selling multi-seat firms the whole time.

The vocabulary is MyCase's, deliberately, so a firm evaluating us recognises
what it is looking at: firm users with a ROLE, an ADMIN flag, per-case LINKING
with an all-cases switch, and per-feature permission LEVELS. That is where the
resemblance stops — nothing here integrates with MyCase, and the feature list
below is ours.

Everything in this module is pure: no Flask, no boto3, no clock beyond
datetime.now. The item shapes live here rather than in an adapter so the
Postgres and in-memory stores cannot drift apart, exactly as core/cases.py does
for the case root.

WHY A FIRM USER HAS NO ID OF ITS OWN, since every other entity in this service
has a uuid and the omission would otherwise look like a slip.

A firm user is keyed by `(firm_id, subject)`, and `subject` is the Cognito
`sub`: server-minted, globally unique, immutable, and already the only thing an
access token carries. A surrogate id would be a THIRD name for the same row,
and every lookup would then have to choose between them — with the failure mode
that the two disagree.

This is not the debtor situation in reverse. A debtor has no server-supplied
identifier at all, so a key there has to be invented from the data; a firm user
arrives with one. The rule both follow is the same: key on an identifier the
server owns, and invent one only when there is none.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from typing import Final, Generic, TypedDict, TypeVar

from insolvia_core import courts
from insolvia_core.errors import FieldValidationError, ValidationError
from insolvia_core.fields import Address, parse_address, prune, text

T = TypeVar("T")

# A job title, and — this is the part that is easy to get wrong — NOT a level
# of access. MyCase keeps them independent and so do we: role drives the
# DEFAULT permission map a new user gets (see `default_permissions`) and
# nothing else. Everything that actually decides what someone can reach is on
# the other three axes: `is_admin`, `access_all_cases`, and the permission map
# itself, all of which an admin can set to anything for anyone.
#
# The trap this avoids is the one where "attorney" quietly comes to mean "can
# see everything". If a firm wants that, they set `access_all_cases` — which is
# a thing they chose, visible in the user's record, rather than a consequence
# of a job title nobody thought of as a permission.
ROLES: Final = ("attorney", "paralegal", "staff")

FIRM_STATUSES: Final = ("active", "suspended")
USER_STATUSES: Final = ("active", "disabled")

# WHAT A PERMISSION CAN BE SET TO. Ordered weakest to strongest, and the order
# is load-bearing — `permits` compares by index, so inserting a level in the
# middle changes what every existing check means. Append, or renumber
# deliberately.
HIDDEN: Final = "hidden"
VIEW_ONLY: Final = "view_only"
ADD_EDIT: Final = "add_edit"
LEVELS: Final = (HIDDEN, VIEW_ONLY, ADD_EDIT)

# THE FEATURES, and this list is ours rather than MyCase's. Theirs enumerates
# billing, tasks, calendars and events, none of which exist here; ours
# enumerates the five things this product actually does.
#
# `extraction_review` names work that does not exist yet (issues 8.7-8.9). That
# is on purpose and is the whole argument for the fail-closed default below: it
# is listed now so it is `hidden` for everyone by default, and grows a meaning
# when the feature lands, rather than appearing one deploy later as something
# every existing user could already do.
CASES: Final = "cases"
INTAKE: Final = "intake"
DOCUMENTS: Final = "documents"
EXTRACTION_REVIEW: Final = "extraction_review"
FIRM_ADMINISTRATION: Final = "firm_administration"
# The firm's reusable creditor library (issue 13.9 / #350) — separate from
# INTAKE because a firm may want a paralegal building the library without
# also handing them every case, or the reverse: full intake access with the
# library left view_only while the firm settles on what belongs in it.
CREDITOR_LIBRARY: Final = "creditor_library"
# Free-text notes on a case, or on a form within it (issue 14.5 / #357) —
# separate from INTAKE because a note is not case data (it never prints on a
# form and carries no provenance, see core/notes.py) and a firm may want
# staff to see the schedule intake without seeing what colleagues have
# scribbled about it, or the reverse.
NOTES: Final = "notes"
# Events and deadlines (issue 14.6 / #358): case-scoped and firm-scoped
# calendar entries, the deadlines generated from a case's filed and § 341
# dates, and the per-user ICS feed. Its own feature rather than a facet of
# CASES because a calendar is read by people who never touch a schedule —
# and because the generated deadlines are the one thing here a firm may
# want everybody to SEE and only the case team to change.
EVENTS: Final = "events"
# Case tasks (issue #356 / 14.4) — the checklist a paralegal, an attorney and
# a client work from. Separate from INTAKE for the same kind of reason
# CREDITOR_LIBRARY is: a staff member who chases documents and completes
# tasks assigned to them should not need intake access to do it, and a firm
# that wants intake locked down while task work continues should be able to
# say so without a second axis.
TASKS: Final = "tasks"
# The client portal (ADR 0023): inviting a debtor to their own case, resending
# and revoking that invitation, and — from #363 — reviewing what they send.
# Its own feature rather than a facet of CASES because inviting a member of
# the public into a GLBA-scope system is an act a firm may want only some of
# its people to perform. HIDDEN BY DEFAULT for every role, ADR 0009's
# list-before-build rule: an admin holds it (admins hold everything), and
# anyone else holds it only once an admin grants it.
CLIENT_PORTAL: Final = "client_portal"
# The firm's client directory (ADR 0022 / #353): the person who outlives any
# one matter — `insolvia_core.firm_clients`. Its own feature rather than a
# facet of CASES or INTAKE for CREDITOR_LIBRARY's reason: a firm may want a
# paralegal keeping the directory without every matter, or the reverse.
# Reaching a client is same firm AND `clients >= view_only`; reaching a case
# stays `access.may_see_case`, unchanged. Every row written before this
# feature existed lacks it and so has it `hidden` (`permission_for`) — the
# maintainer's choice: existing users reach clients only by an admin's grant.
CLIENTS: Final = "clients"
# Electronic filing (ADR 0024): today, enrolling and revoking one's own CM/ECF
# credential in the vault (guardrail 3); with PRs 5-7, the authorization and
# the per-filing approval. HIDDEN BY DEFAULT for every role, CLIENT_PORTAL's
# reasoning and then some: it is the path that will submit a court filing
# under an attorney's signature, it is unfinished until PRs 5-8 land, and so
# nobody holds it by job title — an admin grants it, attorney by attorney.
# Holding it lets a user manage THEIR OWN credential only; nothing here lets
# anyone, admin included, enrol, read or revoke somebody else's.
ELECTRONIC_FILING: Final = "electronic_filing"
FEATURES: Final = (
    CASES,
    INTAKE,
    DOCUMENTS,
    EXTRACTION_REVIEW,
    CREDITOR_LIBRARY,
    NOTES,
    EVENTS,
    TASKS,
    CLIENTS,
    CLIENT_PORTAL,
    ELECTRONIC_FILING,
    FIRM_ADMINISTRATION,
)

MAX_FIRM_NAME: Final = 200
# The cap on a WHOLE display name. It survives the first/last split because the
# transition arm in the parsers below still accepts one — see `split_legacy_name`.
MAX_DISPLAY_NAME: Final = 200
# The cap on one HALF of a name. Deliberately lower than MAX_DISPLAY_NAME: two
# parts at 200 each would allow a 401-character display string, which is not
# what the old cap meant. Reads never run through a parser, so no stored row can
# fail this — only somebody actively editing a part longer than it, which has
# never happened.
MAX_NAME_PART: Final = 100
MAX_EMAIL: Final = 320

# Same shape as core/waitlist.py's. Deliberately loose: this address is a
# display and contact value, and the thing that actually establishes it is
# Cognito, which sends to it.
_EMAIL_RE: Final = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# A Cognito `sub` is a uuid, and this service keys rows on it. Validated rather
# than trusted because the value flows into a sort key (`USER#<subject>`) and
# into a GSI partition key: a `sub` carrying a `#` would produce a key that
# collides with a differently-spelled one.
_SUBJECT_RE: Final = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\Z"
)

# The chapters a firm may default a new case to — the same set
# `insolvia_core.cases.CHAPTERS` admits, restated here rather than imported
# because `cases` already imports this module's neighbours and a cycle is
# not worth one tuple.
_DEFAULT_CHAPTERS: Final = (7, 11, 12, 13)


@dataclass(frozen=True)
class Letterhead:
    """What the firm prints at the top of a letter and on the signer block's
    firm lines (issue #360): the display name (which may differ from the
    tenant's `name`), the office address, a phone and an email. Every field
    is optional — a firm fills in what it has."""

    name: str | None = None
    address: Address = field(default_factory=Address)
    phone: str | None = None
    email: str | None = None


@dataclass(frozen=True)
class SignatureBlock:
    """An attorney's standing signature block (issue #360) — the fields B101
    Part 7 prints that do not change from case to case.

    THE FIELD NAMES ARE `petitions.FilingProfessionalBody`'S, on purpose: the
    petition screen's "use firm default" copies this block onto a case's
    `filing_professional` record, and a block whose keys already are that
    record's needs no mapping to copy. The name is not here — it is the firm
    user's own first and last name — and the firm lines fall back to the
    firm's letterhead when a block leaves them blank.
    """

    bar_number: str | None = None
    bar_state: str | None = None
    firm_name: str | None = None
    address: Address = field(default_factory=Address)
    phone: str | None = None
    email: str | None = None


@dataclass(frozen=True)
class DefaultCourt:
    """A firm's default court and division for new cases — a validated
    registry reference, exactly as a case's own is."""

    court: str
    division: str


@dataclass(frozen=True)
class Assign(Generic[T]):
    """A value a PATCH writes, INCLUDING `None` to clear it.

    Every change class here reads a bare `None` as "leave unchanged", and
    that rule cannot express "take the default away". Wrapping the value
    keeps both meanings without inventing a sentinel: an absent field is
    `None`, a present one is an `Assign`, and an `Assign(None)` clears.
    """

    value: T | None


@dataclass(frozen=True)
class Firm:
    """A law firm — the META item of its partition, and the tenant.

    `created_by` / `created_by_email` are provisioning provenance (#212): the
    staff principal who created the firm through the admin service, straight
    off their verified token. TOLERATED-ABSENT, as None — firms seeded before
    the portal existed carry neither, and a portal renders that honestly as
    "seeded" rather than inventing an author. They are facts about creation,
    not authorization: nothing anywhere grants on them (the same rule
    `case.createdBy` follows).
    """

    id: str
    name: str
    status: str
    created_at: str
    updated_at: str
    created_by: str | None = None
    created_by_email: str | None = None
    # FIRM DEFAULTS (issue #360): what a new case starts with, and what the
    # firm prints. All optional — a firm that has set none of them is exactly
    # the firm every row written before this existed describes, and nothing
    # downstream requires them: they PREFILL, they never decide.
    default_court: DefaultCourt | None = None
    default_chapter: int | None = None
    letterhead: Letterhead | None = None


@dataclass(frozen=True)
class FirmUser:
    """One person at one firm, and everything that decides what they may see.

    Four independent axes, which is more than it looks:

      role              a job title. Drives defaults, decides nothing.
      is_admin          MyCase's "Admin User": every feature, every case, and
                        the ability to manage the firm's users.
      access_all_cases  every case in the firm, without being linked to them
                        one by one. Separate from `is_admin` so a supervising
                        attorney can see the whole caseload without also being
                        able to add users or change anyone's permissions.
      permissions       per-feature level. Consulted through `permission_for`,
                        never read directly — see it for why.

    THE NAME IS TWO FIELDS AND NO STORED DISPLAY STRING. `full_name` composes
    the one a screen renders, so there is exactly one place that decides how the
    halves join. Storing the composed value beside them would be a second owner
    of the same fact, and `apply_user_changes` is where it would go wrong: a
    PATCH that set `first_name` and forgot to recompute would leave a row whose
    two name fields disagreed, with nothing in the type system to notice.

    `""` IS A REAL VALUE on either half, and load-bearing — it means "never
    recorded". Rows written before the split carry one display string, and
    `firm_user_from_item` derives what it can from it; a name it cannot split
    (a single token) yields an empty surname, which is the honest answer and
    what the client's first-run prompt keys on.
    """

    firm_id: str
    subject: str
    email: str
    first_name: str
    last_name: str
    role: str
    is_admin: bool
    access_all_cases: bool
    permissions: Mapping[str, str]
    status: str
    created_at: str
    updated_at: str
    # The attorney's standing signature block (issue #360). Optional on every
    # row and meaningful only for an attorney — but not REFUSED for the other
    # roles, because the role "drives defaults, decides nothing" and a
    # paralegal admitted to the bar next month should not need a row rewrite.
    signature_block: SignatureBlock | None = None


@dataclass(frozen=True)
class FirmDraft:
    """A validated firm creation request, before server-generated identity."""

    name: str


@dataclass(frozen=True)
class FirmUserDraft:
    """A validated request to add someone to a firm.

    No `subject`: the caller does not choose it. It comes back from Cognito
    when the administration route creates the pool user, which is what keeps a
    firm admin from attaching a row to somebody else's identity.
    """

    email: str
    first_name: str
    last_name: str
    role: str
    is_admin: bool
    access_all_cases: bool
    permissions: Mapping[str, str]


@dataclass(frozen=True)
class FirmChanges:
    """A validated PATCH of the firm's own record (#217). None means "leave
    unchanged".

    `status` is deliberately not here and never will be: `set_firm_status` is
    the ONLY legal status write, and it belongs to the admin service — a firm
    suspending itself is a lockout with no self-service recovery, because
    self-signup is off. Future firm-profile fields join this class; the status
    axis does not.

    The three defaults and the letterhead are `Assign`-wrapped so a PATCH
    can clear one (see `Assign`).
    """

    name: str | None = None
    default_court: Assign[DefaultCourt] | None = None
    default_chapter: Assign[int] | None = None
    letterhead: Assign[Letterhead] | None = None


@dataclass(frozen=True)
class FirmUserChanges:
    """A validated PATCH body. None means "leave unchanged" — a caller changing
    a role alone must not silently reset the permission map."""

    first_name: str | None = None
    last_name: str | None = None
    role: str | None = None
    is_admin: bool | None = None
    access_all_cases: bool | None = None
    permissions: Mapping[str, str] | None = None
    status: str | None = None
    signature_block: Assign[SignatureBlock] | None = None


def _timestamp() -> str:
    """Millisecond-precision UTC with a literal Z.

    Milliseconds rather than core/cases.py's microseconds because nothing sorts
    on this value: firm rows are reached by key, and the one index is keyed by
    subject. Same format as core/documents.py, and for the same reason.
    """
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


# ── Permissions ─────────────────────────────────────────────────────


def default_permissions(role: str) -> dict[str, str]:
    """What a new user of `role` gets before an admin touches anything.

    ATTORNEY AND PARALEGAL ARE IDENTICAL, and that is a statement rather than
    an oversight. Both do case work: they open matters, run intake, upload
    documents and will review extracted values. Inventing a difference — only
    attorneys may confirm extraction, say — would be this module deciding a
    firm's internal policy on its behalf, and it would decide it invisibly,
    because nobody reads a defaults table to find out why a paralegal is
    getting a 403.

    Staff is genuinely narrower: they file paperwork and chase documents, so
    documents is add_edit and the case record itself is read-only.

    These are DEFAULTS. An admin can set any user to any level on any feature,
    which is the setting a firm with a different view should use — not a change
    to this function.
    """
    if role == "staff":
        return {
            CASES: VIEW_ONLY,
            INTAKE: VIEW_ONLY,
            DOCUMENTS: ADD_EDIT,
            EXTRACTION_REVIEW: HIDDEN,
            CREDITOR_LIBRARY: VIEW_ONLY,
            # Fail-closed default (issue 14.5 / #357): staff is not named as a
            # default grantee, so this stays HIDDEN until an admin opts them
            # in, the same way EXTRACTION_REVIEW arrived above.
            NOTES: HIDDEN,
            # Staff see the calendar — a deadline is exactly what they chase
            # documents against — but the case team owns what is on it.
            EVENTS: VIEW_ONLY,
            # Staff chase paperwork and complete the tasks assigned to
            # them — the same reasoning that gives them DOCUMENTS, not the
            # narrower CASES/INTAKE treatment.
            TASKS: ADD_EDIT,
            # Staff read the directory — the person they are chasing
            # documents from — and the case team keeps it (ADR 0022).
            CLIENTS: VIEW_ONLY,
            # Fail-closed default (ADR 0023), like NOTES above.
            CLIENT_PORTAL: HIDDEN,
            # Fail-closed default (ADR 0024) — see ELECTRONIC_FILING.
            ELECTRONIC_FILING: HIDDEN,
            FIRM_ADMINISTRATION: HIDDEN,
        }
    return {
        CASES: ADD_EDIT,
        INTAKE: ADD_EDIT,
        DOCUMENTS: ADD_EDIT,
        EXTRACTION_REVIEW: ADD_EDIT,
        CREDITOR_LIBRARY: ADD_EDIT,
        # ATTORNEY AND PARALEGAL, same as every feature in this branch (see
        # the docstring above) — both do case work, and a note is part of it.
        NOTES: ADD_EDIT,
        EVENTS: ADD_EDIT,
        TASKS: ADD_EDIT,
        # Opening a matter starts from a client (ADR 0022), so the people
        # who open matters keep the directory.
        CLIENTS: ADD_EDIT,
        # Hidden for every role until an admin grants it — ADR 0023 lists the
        # feature before its screens exist, and an invitation admits a member
        # of the public, so nobody holds it by job title.
        CLIENT_PORTAL: HIDDEN,
        # Hidden for every role (ADR 0024) — see ELECTRONIC_FILING.
        ELECTRONIC_FILING: HIDDEN,
        # Never a default, for any role. Managing the firm's users is what
        # `is_admin` is, and a second route to it that arrives with a job title
        # would make "who can add users here" unanswerable without reading two
        # fields and this function.
        FIRM_ADMINISTRATION: HIDDEN,
    }


def permission_for(user: FirmUser, feature: str) -> str:
    """This user's level for `feature`. THE ONLY WAY TO READ THE MAP.

    Two things happen here that a `user.permissions[feature]` would not do, and
    both of them are the difference between a permission system and a
    dictionary:

    FAIL CLOSED ON AN UNKNOWN FEATURE. A feature missing from the map — because
    it was added after this user's row was written, or because the row predates
    the map entirely — is `hidden`. The alternative is a KeyError in a route,
    or worse, a `.get(feature, ADD_EDIT)` somebody wrote to stop the KeyError.
    A new feature is invisible until someone grants it.

    A DISABLED USER HAS NO PERMISSIONS. The primary control for this is
    accessor resolution, which refuses to mint an Accessor for a non-active
    user at all, so in practice this branch is unreachable. It is here anyway
    because duplicating a check on the DENY side cannot produce a wrong ALLOW —
    the two can never disagree in the dangerous direction — and it means a
    future caller that gets hold of a FirmUser without going through resolution
    still fails safe.

    An admin gets `add_edit` on everything. That is what MyCase's Admin User
    means and it is why the flag exists; a firm that wants an admin restricted
    on a feature wants that person not to be an admin.
    """
    if user.status != "active":
        return HIDDEN
    if user.is_admin:
        return ADD_EDIT
    level = user.permissions.get(feature, HIDDEN)
    # A level this version does not recognise is also `hidden` — the same
    # fail-closed rule, applied to a value rather than a key. A row written by
    # a newer version with a level we cannot rank must not be ranked wrong.
    return level if level in LEVELS else HIDDEN


def full_name(user: FirmUser) -> str:
    """The display string, composed from the two halves.

    THE ONLY PLACE THAT DECIDES HOW A NAME READS. Every serializer and every
    store adapter calls this rather than joining the halves itself, which is
    what makes "a name is two fields" a decision with one consequence instead of
    a rule six call sites have to remember.

    Drops the separator when a half is empty, so a row that only ever recorded
    one part reads as that part rather than as a name with a stray space.
    """
    return " ".join(part for part in (user.first_name, user.last_name) if part)


def split_legacy_name(value: str) -> tuple[str, str]:
    """Split a single stored display name into a first and last half.

    THE MIGRATION, and it is a guess — which is why it lives in one named
    function that both the read path and the parsers' transition arm call, so
    they cannot disagree about what a given string becomes.

    Splits on the LAST space, so "Mary Anne Smith" keeps "Mary Anne" together
    and takes "Smith" as the surname. That is right far more often than
    splitting on the first space, and wrong for a compound surname ("Mary van
    der Berg" gives "Mary van der"). Wrong is recoverable in ten seconds on the
    account screen; the alternative — refusing to guess and blanking every
    colleague's name until each person next signs in — reads as data loss to a
    whole firm at once.

    A single token yields an empty surname rather than a duplicated one. We do
    not know that person's surname, and saying so is what lets the client ask.
    """
    trimmed = value.strip()
    if not trimmed:
        return ("", "")
    first, _, last = trimmed.rpartition(" ")
    # `rpartition` puts the whole string in the LAST element when there is no
    # separator, which is the single-token case: that token is the first name.
    return (first.strip(), last.strip()) if first else (last.strip(), "")


def is_active_admin(user: FirmUser) -> bool:
    return user.is_admin and user.status == "active"


def would_leave_no_admin(
    users: Iterable[FirmUser],
    *,
    changed: FirmUser | None = None,
    removed: str | None = None,
) -> bool:
    """Whether applying this edit leaves the firm with nobody who can administer it.

    THE ONE IRRECOVERABLE MISTAKE A FIRM ADMIN CAN MAKE, and the reason this
    check exists rather than being left to good sense: self-signup is disabled
    on the pool (`allow_admin_create_user_only`), so a firm with no active
    admin cannot add one back. Nobody inside the firm can fix it. It becomes a
    support ticket and a hand-run script against production data.

    It is easy to reach by accident, too. The admin who set the firm up demotes
    themselves after promoting a colleague — except they promoted the wrong
    person, or that colleague is `disabled`. Or they remove their own account
    because they are leaving the firm, on their last day, with nobody left
    holding the flag.

    Takes the WHOLE staff list rather than a count, because the caller is not
    necessarily the person being changed: an admin may demote another admin,
    and the answer depends on who else is left. Both edits are expressed the
    same way — `changed` is the post-edit record, `removed` is a subject that
    will no longer be there.
    """
    remaining = [
        user
        for user in users
        if user.subject != removed
        and (changed is None or user.subject != changed.subject)
    ]
    if changed is not None and changed.subject != removed:
        remaining.append(changed)
    return not any(is_active_admin(user) for user in remaining)


def permits(user: FirmUser, feature: str, required: str) -> bool:
    """Whether this user may do something needing `required` on `feature`.

    Compares by position in LEVELS, so `add_edit` satisfies a `view_only`
    requirement and nothing satisfies a requirement the caller is `hidden` for.
    """
    if required not in LEVELS:
        raise ValidationError(f"unknown permission level: {required!r}")
    return LEVELS.index(permission_for(user, feature)) >= LEVELS.index(required)


# ── Parsing ─────────────────────────────────────────────────────────


class _FirmUserChangeFields(TypedDict, total=False):
    """`FirmUserChanges`'s fields as keyword arguments, for the two parsers
    that collect them before building one."""

    first_name: str
    last_name: str
    role: str
    is_admin: bool
    access_all_cases: bool
    permissions: Mapping[str, str]
    status: str
    signature_block: Assign[SignatureBlock]


class _FirmChangeFields(TypedDict, total=False):
    """`FirmChanges`'s fields as keyword arguments."""

    name: str
    default_court: Assign[DefaultCourt]
    default_chapter: Assign[int]
    letterhead: Assign[Letterhead]


class _FirmUpdates(TypedDict, total=False):
    """The `Firm` fields `apply_firm_changes` may write."""

    name: str
    default_court: DefaultCourt | None
    default_chapter: int | None
    letterhead: Letterhead | None


class _FirmUserUpdates(TypedDict, total=False):
    """The `FirmUser` fields `apply_user_changes` may write."""

    first_name: str
    last_name: str
    role: str
    is_admin: bool
    access_all_cases: bool
    permissions: Mapping[str, str]
    status: str
    signature_block: SignatureBlock | None


def _parse_name(
    value: object, errors: dict[str, str], *, field: str, cap: int
) -> str | None:
    if not isinstance(value, str) or not value.strip():
        errors[field] = "A name is required."
        return None
    name = value.strip()
    if len(name) > cap:
        errors[field] = f"Please keep this under {cap} characters."
        return None
    return name


def _parse_legacy_name(value: object, errors: dict[str, str]) -> tuple[str, str] | None:
    """Accept a pre-split `displayName` and split it. THE TRANSITION ARM.

    Every parser below takes `firstName`/`lastName`, and also still takes the
    single `displayName` a client written before the split sends. That is not
    politeness — it is the deploy window. The release order puts the API live
    before the new bundle exists, but a browser holding the OLD bundle keeps
    sending the old shape for as long as that tab stays open, and the admin
    service redeploys a step behind the API. Without this arm, "Save name" 400s
    for those callers.

    ONE RELEASE ONLY. The follow-up deletes this function and its three call
    sites; `displayName` stays in RESPONSES indefinitely, where it is derived
    and free.

    A single token is REFUSED rather than stored with an empty surname. An old
    client must not be able to write a row that puts its own user in front of
    the first-run prompt on their next load — that would look like the new
    release had lost their name.
    """
    name = _parse_name(value, errors, field="displayName", cap=MAX_DISPLAY_NAME)
    if name is None:
        return None
    first, last = split_legacy_name(name)
    if not last:
        errors["displayName"] = "Please give both a first and a last name."
        return None
    return (first, last)


def _parse_email(value: object, errors: dict[str, str]) -> str | None:
    if not isinstance(value, str) or not value.strip():
        errors["email"] = "An email address is required."
        return None
    # Lowercased because addresses are matched, and a firm admin typing
    # "Jane@Firm.com" is not adding a second person.
    email = value.strip().lower()
    if len(email) > MAX_EMAIL:
        errors["email"] = f"Please keep this under {MAX_EMAIL} characters."
        return None
    if not _EMAIL_RE.match(email):
        errors["email"] = "That doesn't look like a valid email address."
        return None
    return email


def _parse_role(value: object, errors: dict[str, str]) -> str | None:
    if not isinstance(value, str) or value not in ROLES:
        errors["role"] = "Role must be one of " + ", ".join(ROLES) + "."
        return None
    return value


def _parse_flag(value: object, errors: dict[str, str], *, field: str) -> bool | None:
    # Strictly bool. A truthy string would be the classic way an admin flag
    # gets set by accident: JSON `"false"` is a non-empty string.
    if not isinstance(value, bool):
        errors[field] = "Must be true or false."
        return None
    return value


def _parse_permissions(value: object, errors: dict[str, str]) -> dict[str, str] | None:
    if not isinstance(value, Mapping):
        errors["permissions"] = "Permissions must be an object."
        return None
    parsed: dict[str, str] = {}
    for feature, level in value.items():
        # Unknown features are REFUSED, not dropped. Dropping would leave the
        # admin believing they granted something — the client would echo their
        # own request back and the stored row would disagree. It is also the
        # shape a typo takes ("document" for "documents"), which is the case
        # this actually catches.
        if not isinstance(feature, str) or feature not in FEATURES:
            errors["permissions"] = (
                "Unknown feature. Features are " + ", ".join(FEATURES) + "."
            )
            return None
        if not isinstance(level, str) or level not in LEVELS:
            errors["permissions"] = (
                "Each level must be one of " + ", ".join(LEVELS) + "."
            )
            return None
        parsed[feature] = level
    return parsed


def parse_firm_creation(payload: Mapping[str, object]) -> FirmDraft:
    """Validate a firm creation request. Unknown keys are ignored.

    Status is not accepted: every firm starts `active`, and a caller creating
    one already `suspended` would be describing a state nobody asked for.
    """
    errors: dict[str, str] = {}
    name = _parse_name(payload.get("name"), errors, field="name", cap=MAX_FIRM_NAME)
    if errors or name is None:
        raise FieldValidationError(errors)
    return FirmDraft(name=name)


def _parse_letterhead(
    value: object, errors: dict[str, str]
) -> Assign[Letterhead] | None:
    """`letterhead`: an object to set, `null` to clear. Field errors are
    keyed by dotted path (`letterhead.address.line1`) like the case domain's,
    because the address parser is the case domain's."""
    if value is None:
        return Assign(None)
    if not isinstance(value, Mapping):
        errors["letterhead"] = "Must be an object."
        return None
    before = len(errors)
    parsed = Letterhead(
        name=text(value.get("name"), "letterhead.name", errors, limit=MAX_FIRM_NAME),
        address=parse_address(value.get("address"), "letterhead.address", errors),
        phone=text(value.get("phone"), "letterhead.phone", errors, limit=32),
        email=text(value.get("email"), "letterhead.email", errors, limit=MAX_EMAIL),
    )
    return None if len(errors) > before else Assign(parsed)


def _parse_signature_block(
    value: object, errors: dict[str, str]
) -> Assign[SignatureBlock] | None:
    """`signatureBlock`: an object to set, `null` to clear. The limits are
    `petitions.parse_filing_professional`'s, because the block is copied onto
    that record and must not be able to hold what it would refuse."""
    if value is None:
        return Assign(None)
    if not isinstance(value, Mapping):
        errors["signatureBlock"] = "Must be an object."
        return None
    before = len(errors)
    prefix = "signatureBlock"
    parsed = SignatureBlock(
        bar_number=text(
            value.get("bar_number"), f"{prefix}.bar_number", errors, limit=32
        ),
        bar_state=text(value.get("bar_state"), f"{prefix}.bar_state", errors, limit=2),
        firm_name=text(value.get("firm_name"), f"{prefix}.firm_name", errors),
        address=parse_address(value.get("address"), f"{prefix}.address", errors),
        phone=text(value.get("phone"), f"{prefix}.phone", errors, limit=32),
        email=text(value.get("email"), f"{prefix}.email", errors),
    )
    return None if len(errors) > before else Assign(parsed)


def _parse_default_court(
    payload: Mapping[str, object], errors: dict[str, str]
) -> Assign[DefaultCourt] | None:
    """`defaultCourt` + `defaultDivision`: both strings to set (validated
    against the registry, as a case's own reference is), both `null` to
    clear. One without the other is refused — a division only means
    something inside its court."""
    court = payload.get("defaultCourt")
    division = payload.get("defaultDivision")
    if court is None and division is None:
        return Assign(None)
    if not isinstance(court, str) or not court.strip():
        errors["defaultCourt"] = "Choose a court from the registry, or clear both."
        return None
    if not isinstance(division, str) or not division.strip():
        errors["defaultDivision"] = "Choose the court's division, or clear both."
        return None
    found = courts.division(court.strip(), division.strip())
    if found is None:
        if courts.district(court.strip()) is None:
            errors["defaultCourt"] = "That court is not in the registry."
        else:
            errors["defaultDivision"] = "That division is not one of this court's."
        return None
    record, chosen = found
    return Assign(DefaultCourt(court=record.code, division=chosen.code))


def _parse_default_chapter(value: object, errors: dict[str, str]) -> Assign[int] | None:
    if value is None:
        return Assign(None)
    if isinstance(value, bool) or not isinstance(value, int):
        errors["defaultChapter"] = "Chapter must be a number."
        return None
    if value not in _DEFAULT_CHAPTERS:
        errors["defaultChapter"] = (
            "Chapter must be one of "
            + ", ".join(str(c) for c in _DEFAULT_CHAPTERS)
            + "."
        )
        return None
    return Assign(value)


def parse_firm_user_creation(payload: Mapping[str, object]) -> FirmUserDraft:
    """Validate POST /v1/firm/users. Unknown keys are ignored.

    `role` is required and the other three are optional, which is the split
    that matters: a firm admin adding a paralegal should not have to compose a
    permission map, and the one they get is `default_permissions(role)`. Supply
    `permissions` and it is merged OVER those defaults rather than replacing
    them, so a caller granting one feature does not silently revoke the rest.
    """
    errors: dict[str, str] = {}
    email = _parse_email(payload.get("email"), errors)
    # Both halves are required to add somebody. The explicit pair wins outright
    # when it is present, so a client sending both spellings is not ambiguous —
    # the same "unknown keys are ignored" rule this docstring already states.
    names: tuple[str, str] | None
    if "firstName" in payload or "lastName" in payload:
        first = _parse_name(
            payload.get("firstName"), errors, field="firstName", cap=MAX_NAME_PART
        )
        last = _parse_name(
            payload.get("lastName"), errors, field="lastName", cap=MAX_NAME_PART
        )
        names = (first, last) if first is not None and last is not None else None
    else:
        names = _parse_legacy_name(payload.get("displayName"), errors)
    role = _parse_role(payload.get("role"), errors)

    is_admin = False
    if "isAdmin" in payload:
        parsed_admin = _parse_flag(payload["isAdmin"], errors, field="isAdmin")
        if parsed_admin is not None:
            is_admin = parsed_admin

    access_all_cases = False
    if "accessAllCases" in payload:
        parsed_access = _parse_flag(
            payload["accessAllCases"], errors, field="accessAllCases"
        )
        if parsed_access is not None:
            access_all_cases = parsed_access

    overrides: dict[str, str] = {}
    if "permissions" in payload:
        parsed_permissions = _parse_permissions(payload["permissions"], errors)
        if parsed_permissions is not None:
            overrides = parsed_permissions

    if errors or email is None or names is None or role is None:
        raise FieldValidationError(errors)

    return FirmUserDraft(
        email=email,
        first_name=names[0],
        last_name=names[1],
        role=role,
        is_admin=is_admin,
        access_all_cases=access_all_cases,
        permissions={**default_permissions(role), **overrides},
    )


def parse_firm_user_update(payload: Mapping[str, object]) -> FirmUserChanges:
    """Validate PATCH /v1/firm/users/<subject>.

    `email` is NOT changeable here and its absence is the point: the address on
    this row is the one Cognito authenticates and sends to, and letting a firm
    admin rewrite it in our store would leave two systems disagreeing about who
    someone is. Changing it is a pool operation.

    `permissions` REPLACES the map rather than merging into it, the opposite of
    creation. A PATCH that merged could only ever grant — there would be no way
    to express "take documents away" — so the caller sends the map it wants.
    """
    errors: dict[str, str] = {}
    changes: _FirmUserChangeFields = {}

    # Each half is independently optional here, unlike creation: an admin
    # correcting a misspelled surname sends that half alone, and the other must
    # not be reset by its absence — the same "None means leave unchanged" rule
    # every other field on this parser follows.
    if "firstName" in payload:
        first = _parse_name(
            payload["firstName"], errors, field="firstName", cap=MAX_NAME_PART
        )
        if first is not None:
            changes["first_name"] = first
    if "lastName" in payload:
        last = _parse_name(
            payload["lastName"], errors, field="lastName", cap=MAX_NAME_PART
        )
        if last is not None:
            changes["last_name"] = last
    if (
        "displayName" in payload
        and "firstName" not in payload
        and "lastName" not in payload
    ):
        legacy = _parse_legacy_name(payload["displayName"], errors)
        if legacy is not None:
            changes["first_name"], changes["last_name"] = legacy
    if "role" in payload:
        role = _parse_role(payload["role"], errors)
        if role is not None:
            changes["role"] = role
    if "isAdmin" in payload:
        is_admin = _parse_flag(payload["isAdmin"], errors, field="isAdmin")
        if is_admin is not None:
            changes["is_admin"] = is_admin
    if "accessAllCases" in payload:
        access_all_cases = _parse_flag(
            payload["accessAllCases"], errors, field="accessAllCases"
        )
        if access_all_cases is not None:
            changes["access_all_cases"] = access_all_cases
    if "permissions" in payload:
        permissions = _parse_permissions(payload["permissions"], errors)
        if permissions is not None:
            changes["permissions"] = permissions
    if "status" in payload:
        status = payload["status"]
        if not isinstance(status, str) or status not in USER_STATUSES:
            errors["status"] = "Status must be one of " + ", ".join(USER_STATUSES) + "."
        else:
            changes["status"] = status
    if "signatureBlock" in payload:
        block = _parse_signature_block(payload["signatureBlock"], errors)
        if block is not None:
            changes["signature_block"] = block

    if errors:
        raise FieldValidationError(errors)
    if not changes:
        raise ValidationError("no supported fields to update")
    return FirmUserChanges(**changes)


def parse_self_update(payload: Mapping[str, object]) -> FirmUserChanges:
    """Validate PATCH /v1/me. Unknown keys are ignored.

    Their own name and their own signature block (issue #360) are the two
    things a member may change about themselves. Everything else on the row
    is somebody else's statement about them — role, permissions, the admin
    flag and status are an administrator's writes (parse_firm_user_update),
    and email is a pool fact, for the reason that parser records. So this is
    not parse_firm_user_update with a smaller allowlist by accident: a
    payload carrying `role` here is ignored the same way one carrying `email`
    is there. The signature block joins the name because it is the same kind
    of fact — a bar number is the attorney's own, and an admin retyping it
    for them is the same detour the name prompt was built to remove.

    EITHER HALF ALONE IS ACCEPTED. The account screen sends both; somebody
    fixing only their surname — the common case for a row whose halves were
    derived from a legacy display name — sends one. Requiring both would make
    the correction a rewrite of a value that was already right.
    """
    errors: dict[str, str] = {}
    changes: _FirmUserChangeFields = {}

    if "firstName" in payload:
        first = _parse_name(
            payload["firstName"], errors, field="firstName", cap=MAX_NAME_PART
        )
        if first is not None:
            changes["first_name"] = first
    if "lastName" in payload:
        last = _parse_name(
            payload["lastName"], errors, field="lastName", cap=MAX_NAME_PART
        )
        if last is not None:
            changes["last_name"] = last

    if not changes and not errors and "displayName" in payload:
        legacy = _parse_legacy_name(payload["displayName"], errors)
        if legacy is not None:
            changes["first_name"], changes["last_name"] = legacy
    if "signatureBlock" in payload:
        block = _parse_signature_block(payload["signatureBlock"], errors)
        if block is not None:
            changes["signature_block"] = block

    if errors:
        raise FieldValidationError(errors)
    if not changes:
        raise ValidationError("no supported fields to update")
    return FirmUserChanges(**changes)


def parse_firm_update(payload: Mapping[str, object]) -> FirmChanges:
    """Validate PATCH /v1/firm. Unknown keys are ignored.

    `name`, the three defaults and the letterhead (issue #360). `status`
    lands in the "no supported fields" branch on purpose — see FirmChanges
    for why it never joins, and the admin service's PATCH /v1/firms/<id> for
    where suspend/reactivate lives.

    `defaultCourt` and `defaultDivision` are read as a PAIR: sending either
    key engages the pair, and the pair is validated against the court
    registry exactly as a case's own reference is.
    """
    errors: dict[str, str] = {}
    changes: _FirmChangeFields = {}
    if "name" in payload:
        name = _parse_name(payload["name"], errors, field="name", cap=MAX_FIRM_NAME)
        if name is not None:
            changes["name"] = name
    if "defaultCourt" in payload or "defaultDivision" in payload:
        default_court = _parse_default_court(payload, errors)
        if default_court is not None:
            changes["default_court"] = default_court
    if "defaultChapter" in payload:
        default_chapter = _parse_default_chapter(payload["defaultChapter"], errors)
        if default_chapter is not None:
            changes["default_chapter"] = default_chapter
    if "letterhead" in payload:
        letterhead = _parse_letterhead(payload["letterhead"], errors)
        if letterhead is not None:
            changes["letterhead"] = letterhead
    if errors:
        raise FieldValidationError(errors)
    if not changes:
        raise ValidationError("no supported fields to update")
    return FirmChanges(**changes)


# ── Construction ────────────────────────────────────────────────────


def create_firm(
    draft: FirmDraft,
    *,
    created_by: str | None = None,
    created_by_email: str | None = None,
) -> Firm:
    """A new firm from a validated draft.

    Provenance is keyword-only and optional: the admin service passes the
    staff caller's subject and email from its verified token (#212); the
    seeder passes nothing, which is the truth about a fixture.
    """
    now = _timestamp()
    return Firm(
        id=str(uuid.uuid4()),
        name=draft.name,
        status="active",
        created_at=now,
        updated_at=now,
        created_by=created_by,
        created_by_email=created_by_email,
    )


def set_firm_status(firm: Firm, status: str) -> Firm:
    """A new Firm with `status` applied and updated_at refreshed.

    The ONLY legal write to a firm's status (#212) — suspend and reactivate,
    nothing else. Validated here rather than trusted from a route so an
    unknown status can never reach `firm_item`: accessor resolution reads
    this value on every authenticated request, and a typo'd status would
    fail OPEN or CLOSED depending on which side of the comparison it landed.
    Idempotent — re-suspending a suspended firm refreshes updated_at and
    nothing else, because the admin portal cannot tell whether its first
    request landed.
    """
    if status not in FIRM_STATUSES:
        raise ValidationError(
            "Firm status must be one of " + ", ".join(FIRM_STATUSES) + "."
        )
    return replace(firm, status=status, updated_at=_timestamp())


def apply_firm_changes(firm: Firm, changes: FirmChanges) -> Firm:
    """A new Firm with a validated PATCH applied and updated_at refreshed.

    The firm-side sibling of `apply_user_changes`, and like it this touches
    nothing the changes do not name — provenance survives a rename, and status
    cannot appear here at all (FirmChanges has no such field, by decision).
    """
    updates: _FirmUpdates = {}
    if changes.name is not None:
        updates["name"] = changes.name
    if changes.default_court is not None:
        updates["default_court"] = changes.default_court.value
    if changes.default_chapter is not None:
        updates["default_chapter"] = changes.default_chapter.value
    if changes.letterhead is not None:
        updates["letterhead"] = changes.letterhead.value
    return replace(firm, updated_at=_timestamp(), **updates)


def create_firm_user(draft: FirmUserDraft, *, firm_id: str, subject: str) -> FirmUser:
    """Attach a validated draft to a firm and a Cognito identity.

    Both keys come from the server: `firm_id` from the admin's own resolved
    accessor, `subject` from the pool. Neither is ever read from a request
    body — a firm admin who could name either would be able to add a user to
    another firm, or to bind a row to an identity that is not the one they just
    created.
    """
    if not _SUBJECT_RE.match(subject):
        raise ValidationError("a firm user's subject must be a Cognito sub")
    now = _timestamp()
    return FirmUser(
        firm_id=firm_id,
        subject=subject,
        email=draft.email,
        first_name=draft.first_name,
        last_name=draft.last_name,
        role=draft.role,
        is_admin=draft.is_admin,
        access_all_cases=draft.access_all_cases,
        permissions=dict(draft.permissions),
        status="active",
        created_at=now,
        updated_at=now,
    )


def apply_user_changes(user: FirmUser, changes: FirmUserChanges) -> FirmUser:
    """A new FirmUser with the supplied changes applied and updated_at refreshed.

    CHANGING A ROLE DOES NOT RESET THE PERMISSION MAP. Roles supply defaults at
    creation and nothing after that (`default_permissions`), so promoting a
    paralegal to attorney leaves whatever an admin has since set in place. The
    alternative would quietly undo hand-tuned permissions as a side effect of a
    job-title edit, which is exactly the kind of change nobody attributes to
    the thing that caused it. A caller that wants the new role's defaults sends
    them in the same PATCH.
    """
    updates: _FirmUserUpdates = {}
    # The two name halves are independently applied: a PATCH carrying only a
    # surname leaves the first name alone. This is the reason the FirmUser
    # docstring gives for there being no stored display string — a third
    # update kept in step with these two is how the halves and the whole
    # would drift apart.
    if changes.first_name is not None:
        updates["first_name"] = changes.first_name
    if changes.last_name is not None:
        updates["last_name"] = changes.last_name
    if changes.role is not None:
        updates["role"] = changes.role
    if changes.is_admin is not None:
        updates["is_admin"] = changes.is_admin
    if changes.access_all_cases is not None:
        updates["access_all_cases"] = changes.access_all_cases
    if changes.permissions is not None:
        updates["permissions"] = changes.permissions
    if changes.status is not None:
        updates["status"] = changes.status
    if changes.signature_block is not None:
        updates["signature_block"] = changes.signature_block.value
    return replace(user, updated_at=_timestamp(), **updates)


# ── Keys and the stored item shapes ─────────────────────────────────

# What an item value may be in this table. It USED to be `str | bool |
# dict[str, str]` with the adapter carrying its own three-branch converter;
# the firm defaults (issue #360) added an integer (`defaultChapter`) and two
# nested maps (`letterhead`, `signatureBlock`), so the adapter now uses the
# shared recursive converter every other store uses
# (a jsonb document now), and the alias is the honest `object`.
FirmItemValue = object


def _address_item(address: Address) -> dict[str, object]:
    return {
        "line1": address.line1,
        "line2": address.line2,
        "city": address.city,
        "state": address.state,
        "postal_code": address.postal_code,
        "county": address.county,
        "raw": address.raw,
    }


def _address_from_item(raw: object) -> Address:
    if not isinstance(raw, Mapping):
        return Address()

    def part(key: str) -> str | None:
        value = raw.get(key)
        return str(value) if value is not None else None

    return Address(
        line1=part("line1"),
        line2=part("line2"),
        city=part("city"),
        state=part("state"),
        postal_code=part("postal_code"),
        county=part("county"),
        raw=part("raw"),
    )


def letterhead_item(letterhead: Letterhead) -> dict[str, object]:
    """The letterhead as stored AND as sent — pruned of absent members, the
    same shape rule every case-domain body follows."""
    pruned = prune(
        {
            "name": letterhead.name,
            "address": _address_item(letterhead.address),
            "phone": letterhead.phone,
            "email": letterhead.email,
        }
    )
    return pruned if isinstance(pruned, dict) else {}


def _letterhead_from_item(raw: object) -> Letterhead | None:
    if not isinstance(raw, Mapping):
        return None

    def part(key: str) -> str | None:
        value = raw.get(key)
        return str(value) if value is not None else None

    return Letterhead(
        name=part("name"),
        address=_address_from_item(raw.get("address")),
        phone=part("phone"),
        email=part("email"),
    )


def signature_block_item(block: SignatureBlock) -> dict[str, object]:
    """The signature block as stored AND as sent — pruned, and keyed exactly
    as a `filing_professional` body is (see `SignatureBlock`)."""
    pruned = prune(
        {
            "bar_number": block.bar_number,
            "bar_state": block.bar_state,
            "firm_name": block.firm_name,
            "address": _address_item(block.address),
            "phone": block.phone,
            "email": block.email,
        }
    )
    return pruned if isinstance(pruned, dict) else {}


def _signature_block_from_item(raw: object) -> SignatureBlock | None:
    if not isinstance(raw, Mapping):
        return None

    def part(key: str) -> str | None:
        value = raw.get(key)
        return str(value) if value is not None else None

    return SignatureBlock(
        bar_number=part("bar_number"),
        bar_state=part("bar_state"),
        firm_name=part("firm_name"),
        address=_address_from_item(raw.get("address")),
        phone=part("phone"),
        email=part("email"),
    )


def partition_key(firm_id: str) -> str:
    return f"FIRM#{firm_id}"


def user_sort_key(subject: str) -> str:
    return f"USER#{subject}"


def subject_key(subject: str) -> str:
    return f"USER#{subject}"


def firm_item(firm: Firm) -> dict[str, FirmItemValue]:
    """The exact stored item shape, shared by both FirmStore implementations.

    PK  FIRM#<id>
    SK  META            the firm itself; its users are USER#<subject> in the
                        same partition

    NO GSI KEYS, and that is what makes the by-subject index sparse: it holds
    one entry per user and none for the firm, so a query on it returns people
    rather than a mix of people and the firm they belong to.
    """
    item: dict[str, FirmItemValue] = {
        "PK": partition_key(firm.id),
        "SK": "META",
        "id": firm.id,
        "name": firm.name,
        "status": firm.status,
        "createdAt": firm.created_at,
        "updatedAt": firm.updated_at,
    }
    # Provenance is SPARSE, not null-valued: a pre-portal firm has no author,
    # and an attribute that says so by absence reads the same in the console
    # as it does through firm_from_item's tolerant read (#212).
    if firm.created_by is not None:
        item["createdBy"] = firm.created_by
    if firm.created_by_email is not None:
        item["createdByEmail"] = firm.created_by_email
    # The defaults are sparse the same way: a firm that set none looks
    # exactly like every row written before they existed.
    if firm.default_court is not None:
        item["defaultCourt"] = firm.default_court.court
        item["defaultDivision"] = firm.default_court.division
    if firm.default_chapter is not None:
        item["defaultChapter"] = firm.default_chapter
    if firm.letterhead is not None:
        item["letterhead"] = letterhead_item(firm.letterhead)
    return item


def firm_from_item(item: Mapping[str, FirmItemValue]) -> Firm:
    """Inverse of firm_item. Raises ValidationError on an item this service did
    not write — a corrupt row should fail loudly here rather than become a
    half-populated Firm."""
    try:
        created_by = item.get("createdBy")
        created_by_email = item.get("createdByEmail")
        raw_court = item.get("defaultCourt")
        raw_division = item.get("defaultDivision")
        raw_chapter = item.get("defaultChapter")
        if raw_chapter is not None and not isinstance(raw_chapter, (int, str)):
            raise ValueError(f"defaultChapter is {raw_chapter!r}")
        return Firm(
            id=str(item["id"]),
            name=str(item["name"]),
            status=str(item["status"]),
            created_at=str(item["createdAt"]),
            updated_at=str(item["updatedAt"]),
            # Absent is a real state (a firm seeded before the portal), so
            # these two are the one part of this inverse that does not raise.
            created_by=str(created_by) if created_by is not None else None,
            created_by_email=(
                str(created_by_email) if created_by_email is not None else None
            ),
            # The defaults are tolerated-absent for the same reason. A court
            # stored without its division is read as no default at all —
            # half a reference is not one.
            default_court=(
                DefaultCourt(court=str(raw_court), division=str(raw_division))
                if raw_court is not None and raw_division is not None
                else None
            ),
            default_chapter=int(raw_chapter) if raw_chapter is not None else None,
            letterhead=_letterhead_from_item(item.get("letterhead")),
        )
    except (KeyError, ValueError) as error:
        raise ValidationError(f"stored firm item is malformed: {error}") from error


def firm_user_item(user: FirmUser) -> dict[str, FirmItemValue]:
    """The exact stored item shape, shared by both FirmStore implementations.

    PK      FIRM#<firm_id>      so one Query returns a firm's whole staff list
    SK      USER#<subject>
    GSI1PK  USER#<subject>      the by-subject index: given a token's `sub`,
    GSI1SK  FIRM#<firm_id>      which firm, and what may they do

    THE GSI KEYS ARE THE SIGN-IN LOOKUP'S KEYS. Omitting GSI1PK here does not
    raise anything — it produces a user whom a key-based lookup cannot find,
    with no error in any log. That is why they are written here, unconditionally,
    rather than by an adapter that might have a branch.

    `displayName` IS STILL WRITTEN, and it is derived rather than stored — a
    transition attribute, for ONE release. The release order redeploys the API
    a step ahead of the admin service, and both read these rows through
    `firm_user_from_item`; the older of the two still does `item["displayName"]`
    and would `KeyError` into a 500 on every firm-detail page for the couple of
    minutes between the two legs. The follow-up release drops this line.

    There is no backfill script and there should not be one. Both stores write
    a whole item (`put_item`), so the first edit of any kind converges a legacy
    row on its own; a migration script would be a third writer of this shape,
    which this package's rules forbid.
    """
    item: dict[str, FirmItemValue] = {
        "PK": partition_key(user.firm_id),
        "SK": user_sort_key(user.subject),
        "GSI1PK": subject_key(user.subject),
        "GSI1SK": partition_key(user.firm_id),
        "firmId": user.firm_id,
        "subject": user.subject,
        "email": user.email,
        "firstName": user.first_name,
        "lastName": user.last_name,
        "displayName": full_name(user),
        "role": user.role,
        "isAdmin": user.is_admin,
        "accessAllCases": user.access_all_cases,
        # Stored whole rather than as a set of granted features. A full map is
        # what an operator sees in the console when they ask why someone got a
        # 403, and a feature absent from it still reads as `hidden` through
        # `permission_for` — so the two encodings agree and this one explains
        # itself.
        "permissions": dict(user.permissions),
        "status": user.status,
        "createdAt": user.created_at,
        "updatedAt": user.updated_at,
    }
    # Sparse, like the firm's defaults: absent means "no block", and every
    # row written before the field existed reads that way unchanged.
    if user.signature_block is not None:
        item["signatureBlock"] = signature_block_item(user.signature_block)
    return item


def firm_user_from_item(item: Mapping[str, FirmItemValue]) -> FirmUser:
    """Inverse of firm_user_item.

    The permission map is filtered to features and levels this version knows,
    which is the same fail-closed rule `permission_for` applies, moved to the
    boundary where the value enters the service. A row carrying a feature name
    we do not recognise is not corrupt — it is a row from a newer version — and
    dropping the entry is the reading that cannot over-grant.

    THE NAME IS THE ONE TOLERANT PAIR HERE, the same shape `firm_from_item`'s
    provenance already has. Every other field raises on absence, because its
    absence means a row this service did not write. A row with no `firstName`
    is different: it is a row written before the name was two fields, and there
    are as many of them as there are existing users. It is read by deriving the
    halves from the legacy `displayName` — see `split_legacy_name` for why we
    guess rather than blank it, and for what a single-token name yields.

    A row carrying ONE half and not the other is also tolerated rather than
    treated as corrupt: `PATCH /v1/me` accepts either half alone, so
    half-populated is a state the write path can legitimately produce.
    """
    try:
        raw = item["permissions"]
        permissions = (
            {
                feature: level
                for feature, level in raw.items()
                if feature in FEATURES and level in LEVELS
            }
            if isinstance(raw, dict)
            else {}
        )
        if "firstName" in item or "lastName" in item:
            first_name = str(item.get("firstName", ""))
            last_name = str(item.get("lastName", ""))
        else:
            legacy = item.get("displayName")
            first_name, last_name = split_legacy_name(
                str(legacy) if legacy is not None else ""
            )
        return FirmUser(
            firm_id=str(item["firmId"]),
            subject=str(item["subject"]),
            email=str(item["email"]),
            first_name=first_name,
            last_name=last_name,
            role=str(item["role"]),
            # bool() rather than a cast: these are stored as JSON booleans and
            # come back as Python bools, and a row that somehow holds anything
            # else must not make `is_admin` truthy by accident.
            is_admin=item["isAdmin"] is True,
            access_all_cases=item["accessAllCases"] is True,
            permissions=permissions,
            status=str(item["status"]),
            created_at=str(item["createdAt"]),
            updated_at=str(item["updatedAt"]),
            signature_block=_signature_block_from_item(item.get("signatureBlock")),
        )
    except KeyError as error:
        raise ValidationError(f"stored firm user item is malformed: {error}") from error


def firm_defaults_json(firm: Firm) -> dict[str, object]:
    """The firm's defaults and letterhead as every firm response carries them
    (issue #360) — EXPLICIT NULLS, not absent keys, for the reason `firm_json`
    gives about provenance: a client reading `defaultCourt: null` learns
    "not set", where a missing key would read as an older API. The same
    block rides on `/v1/me`'s firm block, so a case worker who may not read
    `/v1/firm` still gets the defaults the create form prefills from."""
    return {
        "defaultCourt": firm.default_court.court if firm.default_court else None,
        "defaultDivision": (
            firm.default_court.division if firm.default_court else None
        ),
        "defaultChapter": firm.default_chapter,
        "letterhead": (
            letterhead_item(firm.letterhead) if firm.letterhead is not None else None
        ),
    }


def signature_block_json(user: FirmUser) -> dict[str, object] | None:
    return (
        signature_block_item(user.signature_block)
        if user.signature_block is not None
        else None
    )


def firm_json(firm: Firm) -> dict[str, object]:
    """The API representation. Provenance is explicit-null rather than absent:
    a JSON consumer reading `createdBy: null` learns "nobody recorded" (a
    seeded firm), where a missing key would read as "this API version does not
    carry the field"."""
    return {
        "id": firm.id,
        "name": firm.name,
        "status": firm.status,
        "createdAt": firm.created_at,
        "updatedAt": firm.updated_at,
        "createdBy": firm.created_by,
        "createdByEmail": firm.created_by_email,
        **firm_defaults_json(firm),
    }


def firm_summary_json(firm: Firm) -> dict[str, object]:
    """The firm's record as its OWN members see it (#217).

    DELIBERATELY THINNER THAN `firm_json`, the same split firm_user_summary_json
    makes below and for the same kind of reason: `created_by` / `created_by_email`
    name the Insolvia staff member who provisioned the firm, and a staff
    identity is operational metadata for the admin portal — not something a
    tenant response should carry. A firm admin renaming their firm has no use
    for it; an operator auditing provisioning does.
    """
    return {
        "id": firm.id,
        "name": firm.name,
        "status": firm.status,
        "createdAt": firm.created_at,
        "updatedAt": firm.updated_at,
        **firm_defaults_json(firm),
    }


def firm_user_summary_json(user: FirmUser) -> dict[str, object]:
    """A colleague, as anyone in the firm may see them.

    DELIBERATELY THINNER THAN `firm_user_json`, and the difference is the whole
    reason there are two. A case carries `createdBy` as a Cognito subject and
    an assignment list is a list of subjects, so every member of a firm needs
    to be able to turn a subject into a name — otherwise the case list reads
    "opened by 00000000-0000-4000-8000-…".

    That need is satisfied by three fields. It does NOT justify handing every
    paralegal their colleagues' email addresses, permission maps, or whether
    somebody has been disabled — those are the firm's administration, and
    `firm_user_json` is what an administrator gets.

    `displayName` is DERIVED and stays on the wire indefinitely — it is what
    turns a subject into a rendered name, and it costs nothing to compose. The
    two halves ride alongside it for a client that needs to edit them; a client
    that only renders a name reads the one field and does not change at all.

    `signatureBlock` IS here (issue #360), and it is the one addition to the
    three fields that passes the test above: the petition screen's "use firm
    default" needs every attorney's bar number and block, and it is a case
    worker's screen, not an administrator's. A bar number is printed on
    every filing the attorney signs — it is the least private fact on the
    row.
    """
    return {
        "subject": user.subject,
        "firstName": user.first_name,
        "lastName": user.last_name,
        "displayName": full_name(user),
        "role": user.role,
        "signatureBlock": signature_block_json(user),
    }


def firm_user_json(user: FirmUser) -> dict[str, object]:
    """The API representation, for the firm's own administration screens.

    `subject` IS exposed here, unlike `ownerPrincipal` on a case, and the
    difference is who is looking. A case response goes to its owner, for whom
    the subject is their own and carries nothing; this response goes to a firm
    admin managing named colleagues, and the subject is the id every other
    endpoint addresses them by — case assignment takes it in the path. Withheld,
    the screen could list users and not act on them.

    `permissions` is the STORED map, not the effective one. An admin's row may
    say `firm_administration: hidden` while `permission_for` answers `add_edit`
    for them, and showing the resolved value would make the admin flag look
    like it had rewritten the map. `isAdmin` is in the same object; the client
    renders the override.
    """
    return {
        "subject": user.subject,
        "email": user.email,
        "firstName": user.first_name,
        "lastName": user.last_name,
        "displayName": full_name(user),
        "role": user.role,
        "isAdmin": user.is_admin,
        "accessAllCases": user.access_all_cases,
        "permissions": dict(user.permissions),
        "status": user.status,
        "createdAt": user.created_at,
        "updatedAt": user.updated_at,
        "signatureBlock": signature_block_json(user),
    }
