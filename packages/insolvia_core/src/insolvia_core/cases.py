"""Case records: validation, identity, and the stored item shape.

The first product entity (issue 8.3). The logical model this implements is
docs/reference/case-data-model.md — but only its `case` root entity. Debtors,
claims, assets and the rest are separate items under the same partition and
arrive with the intake work; nothing here forecloses them.

Everything in this module is pure: no Flask, no boto3, no clock beyond
datetime.now. The item shape lives here rather than in an adapter so the
Postgres and in-memory stores cannot drift apart, exactly as core/waitlist.py
does for the waitlist table.
"""

from __future__ import annotations

import base64
import binascii
import json
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from dataclasses import field as dataclass_field
from datetime import UTC, datetime
from typing import Final, TypedDict

from insolvia_core import courts, fields
from insolvia_core.case_numbers import case_number_key
from insolvia_core.errors import ConflictError, FieldValidationError, ValidationError

# The chapters an individual debtor can file under. 9 and 15 are municipal and
# cross-border and will never appear in this product.
CHAPTERS = (7, 11, 12, 13)

# THE LIFECYCLE, AS DATA (issue 14.3 / #355). One field, one vocabulary, in
# the order a matter moves through it:
#
#   intake, ready_to_file     RETAINED: the firm has the engagement and is
#                             preparing the petition. A case STARTS here —
#                             there is no prospect case. The funnel before
#                             retention belongs to the CLIENT
#                             (`firm_clients.PROSPECT_STAGES`; the
#                             maintainer's decision of 2026-10-01, recorded
#                             in ADR 0022): a prospect is a client with no
#                             case yet, and opening their first case is the
#                             retained transition.
#   filed                     the petition is on the court's docket.
#   discharged, dismissed     the two OUTCOMES of a filed case.
#   closed                    the court closed the case (after either outcome,
#                             or straight from `filed`).
#
# `filed` used to be terminal and every "is this a filed petition" check in
# the codebase read `status == "filed"`. A discharged or closed case is still
# a filed petition — re-copying a client into it, re-assembling its packet or
# un-amending an item are as wrong there as on `filed` — so those checks read
# `is_filed()` and never the literal.
INTAKE = "intake"
READY_TO_FILE = "ready_to_file"
FILED = "filed"
DISCHARGED = "discharged"
DISMISSED = "dismissed"
CLOSED = "closed"
STATUSES = (INTAKE, READY_TO_FILE, FILED, DISCHARGED, DISMISSED, CLOSED)

# Every status at or after filing — the petition is a court record.
FILED_STATUSES = frozenset({FILED, DISCHARGED, DISMISSED, CLOSED})
# The statuses in which the firm holds the engagement before filing.
RETAINED_STATUSES = frozenset({INTAKE, READY_TO_FILE})

# THE ALLOWED MOVES, and the conservative reading of an issue that names the
# states but not the edges. Forward only, with exactly two ways back:
#
#   - intake <-> ready_to_file. Both are "retained, preparing"; the line
#     between them is a preparer's judgement and gets revised.
#   - closed -> filed. A court reopens a closed case (§ 350(b)); that is a
#     real docket event, not an undo, and the history records it.
#
# Everything else backwards is refused. A filed case does not return to
# preparation — changing a filed petition is an amendment (17.4), and the
# store's `is_filed` checks would otherwise stop protecting it the moment
# somebody moved the status back. A case opened by mistake is deleted, not
# returned to a funnel it was never in. A status set to itself is not a move
# and is accepted (so a client can resend the whole record).
TRANSITIONS: Mapping[str, frozenset[str]] = {
    INTAKE: frozenset({READY_TO_FILE, FILED}),
    READY_TO_FILE: frozenset({INTAKE, FILED}),
    FILED: frozenset({DISCHARGED, DISMISSED, CLOSED}),
    DISCHARGED: frozenset({CLOSED}),
    DISMISSED: frozenset({CLOSED}),
    CLOSED: frozenset({FILED}),
}

# The post-filing facts the court's docket states (#355), each free text: the
# case number in the court's own form ("8:26-bk-01234"), the judge's and the
# trustee's names, and the firm's own file number. Free text because reading
# them from the court is 17.2's, and until then a person types what the
# notice of filing says — a format check here would refuse the one court that
# writes its numbers differently. `office_file_number` is the firm's, not the
# court's, and is settable at any stage.
POST_FILING_TEXT_FIELDS: Final = (
    "case_number",
    "judge",
    "trustee",
    "office_file_number",
)


class PostFilingTexts(TypedDict, total=False):
    """The POST_FILING_TEXT_FIELDS a PATCH names: a value sets, None clears,
    an absent key leaves the field unchanged."""

    case_number: str | None
    judge: str | None
    trustee: str | None
    office_file_number: str | None


class _CaseChangeFields(TypedDict, total=False):
    """`CaseChanges`'s fields as keyword arguments, for `parse_case_update`."""

    chapter: int
    court: CourtReference
    status: str
    exemption_set: str
    filed_at: str
    meeting_341_at: str
    clear_filed_at: bool
    clear_meeting_341_at: bool
    texts: PostFilingTexts


class _CaseUpdates(PostFilingTexts, total=False):
    """The `Case` fields `apply_changes` may write."""

    chapter: int
    status: str
    exemption_set: str
    filed_at: str | None
    meeting_341_at: str | None
    court: str | None
    division: str | None
    district: str


_POST_FILING_TEXT_LIMITS: Mapping[str, int] = {
    "case_number": 40,
    "judge": 120,
    "trustee": 120,
    "office_file_number": 40,
}


def is_filed(status: str) -> bool:
    """Whether a case in `status` has a petition on the court's docket — the
    question every "refused on a filed case" rule asks."""
    return status in FILED_STATUSES


# 106C line 1 — which § 522(b) set the debtor claims (issue #346). Named for
# the MEANING the form prints, never the box index: `federal` is § 522(b)(2),
# the § 522(d) list; `state_and_federal_nonbankruptcy` is § 522(b)(3), the
# domicile state's scheme plus the federal NON-bankruptcy exemptions. A
# case-level fact rather than a petition field because B101 never asks it —
# it is Schedule C's question, answered once for the whole estate, and the
# B106C projection reads it from the case. Whether `federal` is even
# available is the domicile state's opt-out rule, which the exemptions
# registry knows and the API's PATCH route checks (`core/exemption_analysis`);
# this module validates shape only, the usual storage-versus-completeness
# split.
EXEMPTION_SETS = ("state_and_federal_nonbankruptcy", "federal")

# THE COURT IS A REFERENCE INTO THE REGISTRY (issue #360). `district` was
# free text — kept loose on purpose while the authoritative court list
# belonged to the e-filing work — and that work (ADR 0024) delivered the
# list as the `courts/us-bankruptcy` series in `insolvia_core.courts`. A case
# now names its court by the registry's CM/ECF code and its division by the
# division's code, and a write naming a pair the registry does not know is
# refused: every downstream consumer — the matrix's district variance, local
# forms, venue on B101, the deadline rules — wants a court it can look up,
# not a string it has to guess at.
#
# `district` SURVIVES AS THE PRINTED NAME. Twenty-odd readers — every form's
# caption, the Chapter 13 multiplier lookup, B2030's split caption, the AI
# review — consume the district as the name the B101 dropdown prints
# ("Middle District of Florida"), and the registry's `name` is exactly that
# spelling. So the reference is the source of truth and `district` is
# written FROM it on every write, never typed by a client. On a row written
# before the registry existed, `district` holds whatever free text was
# typed and `court`/`division` are None: such a case still reads, still
# prints, and is asked to pick a court the next time its record is edited.

MAX_LIST_LIMIT = 100
DEFAULT_LIST_LIMIT = 50


@dataclass(frozen=True)
class Case:
    """A case record — the META item of its partition.

    A CASE BELONGS TO A FIRM, not to whoever opened it. `owner_principal` used
    to be a Cognito `sub` and that was the single-user assumption in its purest
    form: a colleague at the same firm got a 404 on their own firm's matter,
    and two people could not work one case at all.

    `created_by` keeps the individual, and keeps it as what it actually is — an
    audit fact about who opened the matter, not a permission. It grants nothing
    on its own; the creator reaches the case through the assignment written
    alongside it (see `create_case`), exactly as any other colleague does.
    """

    id: str
    firm_id: str
    created_by: str
    chapter: int
    # The printed district name — see the module comment above `MAX_LIST_LIMIT`
    # for why this is a string beside the reference rather than the reference
    # itself.
    district: str
    status: str
    created_at: str
    updated_at: str
    # The registry reference (`insolvia_core.courts`): the court's CM/ECF
    # code and the division's code. None on a row written before the registry
    # existed — the one legal way for a stored case to lack them.
    court: str | None = None
    division: str | None = None
    # THE PINS (docs/reference/effective-dating.md, "Float, then pin").
    # None until packet assembly runs: a floating case resolves every
    # regulatory series as of today, and nothing is recorded. Packet assembly
    # (issue #96) is the ONE writer: it resolves once and records what it
    # used, in the same operation that stores the packet, so "what forms did
    # this filing use" is answerable forever. RE-assembly before filing
    # re-pins; a filed case never re-resolves.
    #
    # `form_revisions` maps form series id -> `effective_date[+sequence]`
    # (FormRelease.pin). `constants_set_id` is the pinned release id of the
    # `code/dollar-amounts` series (issue #99) — assembly resolves it as of
    # the same date as the forms and records both in one write.
    form_revisions: Mapping[str, str] | None = None
    constants_set_id: str | None = None
    # 106C line 1's election, one of EXEMPTION_SETS. None until the preparer
    # chooses — and in an opt-out state the law forces the answer whether or
    # not one is stored, which the analysis and the B106C projection both
    # apply on read rather than writing a value nobody chose.
    exemption_set: str | None = None
    # THE TWO POST-FILING DATES the deadline engine counts from (issue 14.6 /
    # #358), as form dates — `YYYY-MM-DD`, no time, no zone — because each is
    # a calendar fact the court's docket states, not an instant this server
    # observed. `filed_at` is the petition date, which in a voluntary case IS
    # the order for relief (§ 301(b)); `meeting_341_at` is the FIRST date the
    # court set for the § 341(a) meeting, the anchor Rules 4004(a), 4007(c)
    # and 1007(c) count from — a continued meeting does not move it. Both are
    # None until somebody records them, and the smallest addition that lets
    # a deadline exist at all; the rest of the post-filing record (#355)
    # sits below. Once filed, `filed_at` may not be cleared (`apply_changes`).
    filed_at: str | None = None
    meeting_341_at: str | None = None
    # The post-filing docket facts (POST_FILING_TEXT_FIELDS), None until
    # somebody records them.
    case_number: str | None = None
    judge: str | None = None
    trustee: str | None = None
    office_file_number: str | None = None
    # ARCHIVED: out of the firm's working list, still the firm's record. An
    # attribute rather than a status because archiving is orthogonal to the
    # lifecycle — a closed case and a dismissed one are both archived,
    # and each must still say which it was. Who and when, together or not
    # at all.
    archived_at: str | None = None
    archived_by: str | None = None
    # SOFT-DELETED: the case and everything under it are unreachable through
    # every read (`access.may_see_case` refuses it), and nothing is removed —
    # the retention posture in docs/reference/case-data-model.md.
    deleted_at: str | None = None
    deleted_by: str | None = None

    @property
    def archived(self) -> bool:
        return self.archived_at is not None

    @property
    def deleted(self) -> bool:
        return self.deleted_at is not None


# THE LIFECYCLE HISTORY (ADR 0027): one ordered series of events per case.
# Only `status` events are written today; `conversion` and the two
# confirmation kinds arrive with ADR 0027 row 3, and the period reader
# below already reads conversions.
STATUS_EVENT = "status"
CONVERSION_EVENT = "conversion"
LIFECYCLE_KINDS = (
    STATUS_EVENT,
    CONVERSION_EVENT,
    "confirmation",
    "confirmation_denied",
)

# Where an event came from: a person (web or MCP), the filing worker's own
# `filed` (ADR 0024), or an accepted court-notice candidate (#369, later).
MANUAL = "manual"
FILING_WORKER = "filing-worker"
COURT_NOTICE = "court_notice"
PROVENANCES = (MANUAL, FILING_WORKER, COURT_NOTICE)


@dataclass(frozen=True)
class LifecycleEvent:
    """One event in a case's lifecycle history (ADR 0027).

    Written in the same transaction as the case record it describes
    (`CaseStore.update`, `FilingStore.transition`/`resolve`), so the history
    cannot disagree with the case's `status` and `chapter`: an event that
    landed has its move, and a move that landed has its event.

    Two dates: `effective_on` is the court's (a plain `YYYY-MM-DD`, never an
    instant), `recorded_at`/`recorded_by` are Insolvia's.
    """

    case_id: str
    kind: str
    effective_on: str
    recorded_at: str
    recorded_by: str
    provenance: str
    # status: the move, and the chapter the case was in when it moved — on
    # the first `filed` event that is the PETITION CHAPTER.
    from_status: str | None = None
    to_status: str | None = None
    chapter: int | None = None
    # The electronic filing that made this move (ADR 0024 PR 8) — the filing
    # worker's `filed`, or the attorney's resolution of a hand-back.
    filing_id: str | None = None
    # conversion (ADR 0027 row 3).
    from_chapter: int | None = None
    to_chapter: int | None = None


@dataclass(frozen=True)
class ChapterPeriod:
    """The case was in `chapter` from `start` until `end` (None: still is).
    Derived from the events, never stored (ADR 0027)."""

    chapter: int
    start: str
    end: str | None = None


# Who `recorded_by` names when the filing worker moved the case: it has no
# person's subject, and inventing one would put a machine where the history
# promises a who. The filing id beside it says which filing.
FILING_WORKER_ACTOR = "filing-worker"


@dataclass(frozen=True)
class CaseAssignment:
    """One person linked to one case — MyCase's "linked to a case".

    An item in the CASE's partition rather than a list on the case record, and
    that is the design rather than an implementation detail: the row IS the
    entry in the `by-assignee` index, so linking somebody to a matter and
    making it appear in their listing are a single write. A list attribute
    would need a second write to an index that could then disagree with it.
    """

    case_id: str
    subject: str
    # Denormalised from the case, and it has to be: GSI2SK is
    # "<created_at>#<case_id>", so an assignment must carry the CASE's creation
    # time to sort into the same order the firm-wide listing uses. Its own
    # timestamp would order somebody's list by when they were added to matters
    # rather than by when the matters were opened.
    case_created_at: str
    assigned_at: str
    assigned_by: str


@dataclass(frozen=True)
class CourtReference:
    """A validated `{court, division}` pair — the registry knows it, and
    `district` is the name the registry prints for it."""

    court: str
    division: str
    district: str


@dataclass(frozen=True)
class CaseDraft:
    """A validated creation request, before server-generated identity."""

    chapter: int
    court: CourtReference
    # The firm clients the case is opened for (ADR 0022), in filing-role
    # order: the first is Debtor 1, the second — when present — Debtor 2.
    # Ids only: whether each names a client of THIS firm is the route's
    # question, answered against the firm store, not the parser's.
    client_ids: tuple[str, ...] = ()


@dataclass(frozen=True)
class ClientCase:
    """One entry of a client's case list (`GET /v1/firm/clients/<id>/cases`):
    a case the caller may see, and which debtor of it the client is."""

    case: Case
    filing_role: str


@dataclass(frozen=True)
class CaseChanges:
    """A validated PATCH body. None means "leave unchanged" — which is why
    these are Optional rather than defaulted: a client that omits `court`
    must not silently blank it."""

    chapter: int | None = None
    court: CourtReference | None = None
    status: str | None = None
    exemption_set: str | None = None
    # The two dates are the one place "None means unchanged" is not enough:
    # a filed date entered by mistake has to be removable, and a removed
    # anchor has to take its generated deadlines with it. So a PATCH sends
    # explicit JSON `null` to clear one, which the parser records as the
    # matching `clear_*` flag — two facts, two fields, no sentinel object
    # for mypy to squint at.
    filed_at: str | None = None
    meeting_341_at: str | None = None
    clear_filed_at: bool = False
    clear_meeting_341_at: bool = False
    # The post-filing text fields (POST_FILING_TEXT_FIELDS) the body named:
    # a value sets, None clears — `fields.text`'s rule that a blank box and
    # an absent value are one state. Absent from the map means unchanged.
    texts: PostFilingTexts = dataclass_field(default_factory=PostFilingTexts)

    @property
    def touches_deadline_anchors(self) -> bool:
        """Whether applying this changes anything the deadline engine reads —
        a date, a cleared date, or the chapter (the rule table is keyed by
        it). The case route regenerates on exactly this."""
        return (
            self.filed_at is not None
            or self.meeting_341_at is not None
            or self.clear_filed_at
            or self.clear_meeting_341_at
            or self.chapter is not None
        )


@dataclass(frozen=True)
class CasePage:
    """One page of the cases a caller may see, newest first."""

    cases: tuple[Case, ...]
    next_cursor: str | None


def _timestamp() -> str:
    """Microsecond-precision UTC with a literal Z.

    Fixed width and Z-suffixed is not cosmetic: GSI1SK sorts
    lexicographically, so a "+00:00" offset is the same instant that sorts
    wrong and silently misorders GET /v1/cases. The infra module's comment
    says the same thing from the other side.

    MICROseconds rather than the milliseconds core/waitlist.py uses, because
    the two tables order differently. GSI1SK is "<createdAt>#<id>" and the id
    is a random uuid4, so two cases sharing a timestamp sort arbitrarily
    rather than by creation order. Milliseconds made that reachable by two
    ordinary back-to-back requests; microseconds make it vanishingly
    unlikely. It remains a tie-break, not a guarantee — if strict total
    ordering is ever needed, the id has to become sortable, and that is a
    schema change rather than a formatting one.
    """
    return datetime.now(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")


def _parse_chapter(value: object, errors: dict[str, str]) -> int | None:
    # bool is an int in Python, and `True` would otherwise validate as
    # chapter 1 and fail the membership test with a confusing message.
    if isinstance(value, bool) or not isinstance(value, int):
        errors["chapter"] = "Chapter must be a number."
        return None
    if value not in CHAPTERS:
        errors["chapter"] = (
            "Chapter must be one of " + ", ".join(str(c) for c in CHAPTERS) + "."
        )
        return None
    return value


def _parse_court(
    payload: Mapping[str, object], errors: dict[str, str]
) -> CourtReference | None:
    """The `court` + `division` pair, validated against the registry.

    THE PAIR TRAVELS TOGETHER. A division only means something inside its
    court, so a PATCH carrying one without the other is refused rather than
    guessed at — and the message lands on the half that is missing, so the
    client can put it next to the right control.

    A free-text `district` in the body is refused by name (not ignored):
    every client that sent one was writing the field this reference
    replaces, and a silent 400 keyed to a control the screen no longer has
    would be undiagnosable. The registry's message says what to send.
    """
    court = payload.get("court")
    division = payload.get("division")
    if not isinstance(court, str) or not court.strip():
        errors["court"] = "Choose the bankruptcy court this case will be filed in."
        return None
    if not isinstance(division, str) or not division.strip():
        errors["division"] = "Choose the court's division."
        return None
    found = courts.division(court.strip(), division.strip())
    if found is None:
        if courts.district(court.strip()) is None:
            errors["court"] = "That court is not in the registry."
        else:
            errors["division"] = "That division is not one of this court's."
        return None
    record, chosen = found
    return CourtReference(court=record.code, division=chosen.code, district=record.name)


def _refuse_typed_district(
    payload: Mapping[str, object], errors: dict[str, str]
) -> None:
    if "district" in payload:
        errors["district"] = (
            "The district is no longer typed — send `court` and `division`"
            " from the court registry (GET /v1/courts) and the district name"
            " is derived."
        )


def _parse_status(value: object, errors: dict[str, str]) -> str | None:
    if not isinstance(value, str) or value not in STATUSES:
        errors["status"] = "Status must be one of " + ", ".join(STATUSES) + "."
        return None
    return value


def _parse_post_filing_texts(
    payload: Mapping[str, object], errors: dict[str, str]
) -> PostFilingTexts:
    """The post-filing text fields the body NAMES — a value sets, null or a
    blank string clears (`fields.text`'s rule), absent leaves it alone."""
    texts: PostFilingTexts = {}
    for name in POST_FILING_TEXT_FIELDS:
        if name not in payload:
            continue
        before = len(errors)
        parsed = fields.text(
            payload[name], name, errors, limit=_POST_FILING_TEXT_LIMITS[name]
        )
        if len(errors) == before:
            texts[name] = parsed
    return texts


def _parse_exemption_set(value: object, errors: dict[str, str]) -> str | None:
    if not isinstance(value, str) or value not in EXEMPTION_SETS:
        errors["exemption_set"] = (
            "Exemption set must be one of " + ", ".join(EXEMPTION_SETS) + "."
        )
        return None
    return value


def _parse_form_date(value: object, field: str, errors: dict[str, str]) -> str | None:
    """`YYYY-MM-DD`, parsed rather than pattern-matched — the same rule
    `fields.form_date` applies to every schedule date, restated here because
    this module predates that helper and imports nothing from it."""
    if not isinstance(value, str) or not value.strip():
        errors[field] = "Must be a date in YYYY-MM-DD form."
        return None
    stripped = value.strip()
    try:
        parsed = datetime.strptime(stripped, "%Y-%m-%d")
    except ValueError:
        errors[field] = "Must be a date in YYYY-MM-DD form."
        return None
    if parsed.strftime("%Y-%m-%d") != stripped:
        errors[field] = "Must be a date in YYYY-MM-DD form."
        return None
    return stripped


MAX_CASE_CLIENTS = 2


def _parse_client_ids(value: object, errors: dict[str, str]) -> tuple[str, ...]:
    """`client_ids`: one or two distinct client ids, Debtor 1 first (ADR 0022).

    Two, not three: a non-filing spouse is not the firm's client and need not
    be one, so opening a case never requires them — linking one afterwards is
    the debtor link route's. The same client twice is refused here because it
    is refused everywhere: one client, one role per case, or the `by-client`
    index lists the case twice.
    """
    if not isinstance(value, list) or not value:
        errors["client_ids"] = "Choose the client this case is for."
        return ()
    if len(value) > MAX_CASE_CLIENTS:
        errors["client_ids"] = "A case is opened for one client, or two filing jointly."
        return ()
    if not all(isinstance(item, str) and item.strip() for item in value):
        errors["client_ids"] = "Each client must be a client id."
        return ()
    ids = tuple(str(item).strip() for item in value)
    if len(set(ids)) != len(ids):
        errors["client_ids"] = "The same client cannot be both debtors on one case."
        return ()
    return ids


def parse_case_creation(
    payload: Mapping[str, object], *, require_clients: bool = True
) -> CaseDraft:
    """Validate POST /v1/cases. Unknown keys are ignored.

    Status is deliberately NOT accepted here: every case starts at "intake",
    and letting a client create one already marked "filed" would be a lie the
    server told on its behalf. There is no prospect CASE — the funnel before
    retention is the client's (`firm_clients.PROSPECT_STAGES`).

    `client_ids` is REQUIRED (ADR 0022): a case is opened for a client, and a
    debtor without one is a state the store no longer produces.
    `require_clients=False` exists for the callers that build a case with no
    request behind it — the seed loader until its fixtures name clients, and
    tests that compose stores directly — never for a route.
    """
    errors: dict[str, str] = {}
    chapter = _parse_chapter(payload.get("chapter"), errors)
    _refuse_typed_district(payload, errors)
    court = _parse_court(payload, errors)
    client_ids = (
        _parse_client_ids(payload.get("client_ids"), errors) if require_clients else ()
    )
    # The None checks are redundant with `errors` but they are what narrows
    # the types, and a redundant guard beats an assert that a future -O strips.
    if errors or chapter is None or court is None:
        raise FieldValidationError(errors)
    return CaseDraft(chapter=chapter, court=court, client_ids=client_ids)


def parse_case_update(payload: Mapping[str, object]) -> CaseChanges:
    """Validate PATCH /v1/cases/<id>.

    Only supplied keys are validated, so a caller changing the court alone
    is not forced to resend the chapter. An empty body is rejected rather than
    treated as a no-op — it is far more likely to be a client bug than an
    intent, and a silent 200 would hide it.
    """
    errors: dict[str, str] = {}
    changes: _CaseChangeFields = {}

    if "chapter" in payload:
        chapter = _parse_chapter(payload["chapter"], errors)
        if chapter is not None:
            changes["chapter"] = chapter
    _refuse_typed_district(payload, errors)
    if "court" in payload or "division" in payload:
        court = _parse_court(payload, errors)
        if court is not None:
            changes["court"] = court
    if "status" in payload:
        status = _parse_status(payload["status"], errors)
        if status is not None:
            changes["status"] = status
    texts = _parse_post_filing_texts(payload, errors)
    if texts:
        changes["texts"] = texts
    if "exemption_set" in payload:
        exemption_set = _parse_exemption_set(payload["exemption_set"], errors)
        if exemption_set is not None:
            changes["exemption_set"] = exemption_set
    # The two deadline anchors: a date sets, an explicit null clears. Absent
    # means unchanged, like every other key here.
    dates: dict[str, str] = {}
    for field in ("filed_at", "meeting_341_at"):
        if field not in payload:
            continue
        if payload[field] is None:
            if field == "filed_at":
                changes["clear_filed_at"] = True
            else:
                changes["clear_meeting_341_at"] = True
            continue
        parsed_date = _parse_form_date(payload[field], field, errors)
        if parsed_date is not None:
            dates[field] = parsed_date
            changes[field] = parsed_date
    # Only checkable when both arrive together; against a stored date it is
    # the route's read-modify-write that knows both, and a meeting before
    # the petition there is a data-entry slip the deadline engine tolerates
    # (it counts from whatever the case says) rather than a refused save.
    if (
        "filed_at" in dates
        and "meeting_341_at" in dates
        and dates["meeting_341_at"] < dates["filed_at"]
    ):
        errors["meeting_341_at"] = "The § 341 meeting cannot precede the petition."

    if errors:
        raise FieldValidationError(errors)
    if not changes:
        raise ValidationError("no supported fields to update")
    return CaseChanges(**changes)


def create_case(
    draft: CaseDraft, *, firm_id: str, created_by: str
) -> tuple[Case, CaseAssignment]:
    """Stamp a draft with server-generated identity, and link its creator.

    Both keys come from the caller's resolved accessor, never from the request
    body — a client cannot create a case in another firm because it has no way
    to say so.

    THE ASSIGNMENT IS NOT OPTIONAL AND IT IS RETURNED HERE, not left to the
    route, because the failure it prevents is silent and total: a paralegal
    without `access_all_cases` who opens a matter and is not linked to it has
    created a case they cannot see, cannot list, and cannot reach by id. It
    would look exactly like the case never being saved.

    They are returned as a pair for the store to write TOGETHER. Two separate
    writes have a window in which the first succeeded and the second did not,
    and that window produces precisely the invisible case above — so
    CaseStore.create takes both and writes them in one transaction.

    An admin gets one too. It costs one small item and it means "who is on
    this matter" has one answer rather than "the assignees, plus whoever
    created it, plus anyone with access_all_cases".
    """
    now = _timestamp()
    case = Case(
        id=str(uuid.uuid4()),
        firm_id=firm_id,
        created_by=created_by,
        chapter=draft.chapter,
        district=draft.court.district,
        status=INTAKE,
        created_at=now,
        updated_at=now,
        court=draft.court.court,
        division=draft.court.division,
    )
    return case, assign_case(case, subject=created_by, assigned_by=created_by)


def assign_case(case: Case, *, subject: str, assigned_by: str) -> CaseAssignment:
    """Link `subject` to `case`. `assigned_by` is the person doing the linking
    — the same value as `subject` when a case is being opened, and a firm
    admin's when someone is added to an existing matter."""
    return CaseAssignment(
        case_id=case.id,
        subject=subject,
        case_created_at=case.created_at,
        assigned_at=_timestamp(),
        assigned_by=assigned_by,
    )


def apply_changes(case: Case, changes: CaseChanges) -> Case:
    """A new Case with the supplied changes applied and updated_at refreshed —
    or a refusal, when the changes would break the lifecycle's rules.

    A court change writes all three of `court`, `division` and `district`
    in one step — the printed name is derived from the reference and must
    never be left describing the previous court.

    THE LIFECYCLE IS CHECKED HERE, against the result, so no writer can
    apply a change without it:

    - a status move must be one of TRANSITIONS (409 otherwise — the request
      is well-formed, the case is just not somewhere it can go from);
    - reaching `filed` needs a filed date and a case number, in this request
      or already stored — a filed case without them is a filing nobody can
      find on the docket, and the deadline engine has nothing to count from
      (400, keyed to the missing field);
    - a filed case keeps both: clearing either would leave the deadlines
      and the docket entry with no anchor (400);
    """
    updates: _CaseUpdates = {}
    if changes.chapter is not None:
        updates["chapter"] = changes.chapter
    if changes.status is not None:
        updates["status"] = changes.status
    if changes.exemption_set is not None:
        updates["exemption_set"] = changes.exemption_set
    if changes.filed_at is not None:
        updates["filed_at"] = changes.filed_at
    if changes.meeting_341_at is not None:
        updates["meeting_341_at"] = changes.meeting_341_at
    if changes.clear_filed_at:
        updates["filed_at"] = None
    if changes.clear_meeting_341_at:
        updates["meeting_341_at"] = None
    if changes.court is not None:
        updates["court"] = changes.court.court
        updates["division"] = changes.court.division
        updates["district"] = changes.court.district
    for text_field in POST_FILING_TEXT_FIELDS:
        if text_field in changes.texts:
            updates[text_field] = changes.texts[text_field]

    status = changes.status if changes.status is not None else case.status
    if status != case.status and status not in TRANSITIONS.get(
        case.status, frozenset()
    ):
        raise ConflictError(
            f"A case cannot move from {case.status!r} to {status!r}."
            + (
                " A filed petition is changed by amendment, not by moving it back."
                if is_filed(case.status)
                else ""
            )
        )
    errors: dict[str, str] = {}
    if is_filed(status):
        # Checked on the way IN, and against a clear once there — not on
        # every edit, so a case filed before these rules existed can still
        # have its § 341 date recorded without first being made whole.
        entering = not is_filed(case.status)
        for name, label in (("filed_at", "filed date"), ("case_number", "case number")):
            value = updates.get(name, getattr(case, name))
            if value is None and (entering or name in updates):
                errors[name] = f"A filed case needs its {label}."
    if errors:
        raise FieldValidationError(errors)
    return replace(case, updated_at=_timestamp(), **updates)


def lifecycle_event(
    before: Case,
    after: Case,
    *,
    history: Sequence[LifecycleEvent],
    recorded_by: str,
    provenance: str = MANUAL,
    filing_id: str | None = None,
) -> LifecycleEvent | None:
    """THE ONE WRITER of the lifecycle history (ADR 0027): the event for a
    write that moved `before` to `after`, or None when nothing the history
    records moved. The caller stores it with `after` in one transaction.

    `history` is the case's events as read (oldest first). This owns:
    - the ordering: an event is recorded after the case's latest one;
    - the date checks: from the petition on, an event takes effect no
      earlier than the petition date or the case's previous event.

    A status move takes effect on the petition date when it files the case,
    otherwise on the day it is recorded. A chapter edit before filing is a
    preparation choice and records nothing; after filing it is a conversion
    (row 3), which is refused before this is reached.
    """
    if before.status == after.status:
        return None
    recorded_at = after.updated_at
    entering = not is_filed(before.status) and is_filed(after.status)
    # shortcut: a move whose court date we are not told takes the UTC date it
    # was recorded (an evening move in the US reads as the next day); take
    # the court's date from the request when row 3 adds dated moves.
    effective_on = after.filed_at if entering and after.filed_at else recorded_at[:10]
    latest = history[-1] if history else None
    if latest is not None and latest.recorded_at >= recorded_at:
        raise ConflictError("The case's history moved on — reload it and try again.")
    if is_filed(before.status):
        floors = [before.filed_at] if before.filed_at else []
        if latest is not None and is_filed(latest.to_status or FILED):
            floors.append(latest.effective_on)
        if any(effective_on < floor for floor in floors):
            raise FieldValidationError(
                {
                    "status": "This takes effect before the case's petition"
                    " or its previous event."
                }
            )
    return LifecycleEvent(
        case_id=after.id,
        kind=STATUS_EVENT,
        effective_on=effective_on,
        recorded_at=recorded_at,
        recorded_by=recorded_by,
        provenance=provenance,
        from_status=before.status,
        to_status=after.status,
        chapter=after.chapter,
        filing_id=filing_id,
    )


def file_case(
    case: Case,
    *,
    case_number: str,
    filed_at: str,
    history: Sequence[LifecycleEvent],
    recorded_by: str,
    provenance: str,
    filing_id: str,
) -> tuple[Case, LifecycleEvent]:
    """The case moved to `filed` by an electronic filing (ADR 0024 PR 8):
    the court's case number and the petition date, and the `filed` event
    that says which filing did it — the lifecycle's own rules, through
    `apply_changes` and `lifecycle_event`, so this is the same move a
    person's PATCH would make and is refused where theirs would be.

    The CALLER checks `is_filed` first and does not call this on a case
    that is already filed — the filing's outcome is then recorded on the
    filing alone and the docket facts a person entered are left as they
    are."""
    if is_filed(case.status):
        raise ConflictError("This case is already filed.")
    errors: dict[str, str] = {}
    _parse_form_date(filed_at, "filed_at", errors)
    if not case_number.strip():
        errors["case_number"] = "A filed case needs its case number."
    if errors:
        raise FieldValidationError(errors)
    after = apply_changes(
        case,
        CaseChanges(
            status=FILED,
            filed_at=filed_at,
            texts={"case_number": case_number.strip()},
        ),
    )
    event = lifecycle_event(
        case,
        after,
        history=history,
        recorded_by=recorded_by,
        provenance=provenance,
        filing_id=filing_id,
    )
    assert event is not None  # the status moved: not filed -> filed
    return after, event


def parse_archive(payload: Mapping[str, object]) -> bool:
    """`PUT /v1/cases/<id>/archived`'s body: `{"archived": true|false}`."""
    value = payload.get("archived")
    if not isinstance(value, bool):
        raise FieldValidationError({"archived": "Must be true or false."})
    return value


def set_archived(case: Case, *, archived: bool, by: str) -> Case:
    """The case archived (stamped with who and when) or restored to the
    working list. Archiving an archived case keeps its first stamp — the
    question "since when" has one answer."""
    if archived == case.archived:
        return case
    if archived:
        now = _timestamp()
        return replace(case, archived_at=now, archived_by=by, updated_at=now)
    return replace(case, archived_at=None, archived_by=None, updated_at=_timestamp())


def deletion_refusal(case: Case) -> str | None:
    """Why this case may not be deleted, or None.

    A FILED case is refused, whatever happened to it since: its petition is
    a court record the firm must be able to produce, and archiving is how a
    finished matter leaves the working list. What may be deleted is a matter
    that never reached the court — an intake opened by mistake, a matter the
    client walked away from before filing."""
    if is_filed(case.status):
        return (
            "A filed case cannot be deleted — its petition is a court record."
            " Archive it instead."
        )
    return None


def mark_deleted(case: Case, *, by: str) -> Case:
    now = _timestamp()
    return replace(case, deleted_at=now, deleted_by=by, updated_at=now)


def pin_case(
    case: Case, *, form_revisions: Mapping[str, str], constants_set_id: str
) -> Case:
    """The pinned case packet assembly writes (effective-dating.md).

    A new Case with `form_revisions` and `constants_set_id` recorded and
    updated_at refreshed. Re-pinning an already-pinned case is the
    re-assembly rule working as designed: the new pins replace the old ones
    outright, because the new packet is now the one the pins describe. Both
    pins are required — a packet that resolved its forms also resolved its
    dollar amounts, and recording one without the other would make "what did
    this filing use" half-answerable.
    """
    return replace(
        case,
        form_revisions=dict(form_revisions),
        constants_set_id=constants_set_id,
        updated_at=_timestamp(),
    )


def partition_key(case_id: str) -> str:
    return f"CASE#{case_id}"


def firm_key(firm_id: str) -> str:
    return f"FIRM#{firm_id}"


def assignee_key(subject: str) -> str:
    return f"ASSIGNEE#{subject}"


def client_key(client_id: str) -> str:
    """GSI3PK on a debtor item that names a firm client — the `by-client`
    index's partition (ADR 0022). `CLIENT#` is free in THIS table: the
    portal binding's `CLIENT#<subject>` rows live in the firm table, and a
    GSI key is a different namespace from a sort key in any case."""
    return f"CLIENT#{client_id}"


def listing_sort_key(created_at: str, case_id: str) -> str:
    """The value BOTH listing indexes sort on, defined once.

    GSI1SK on the case and GSI2SK on its assignments must be built the same
    way, or the two listings order differently and a user whose
    `access_all_cases` is flipped sees their cases jump around. Sorting is
    lexicographic, which is why `_timestamp` is fixed-width and Z-suffixed.
    """
    return f"{created_at}#{case_id}"


def case_item(case: Case) -> dict[str, object]:
    """The exact stored item shape, shared by both CaseStore implementations.

    PK      CASE#<id>
    SK      META                    the case root; child entities take
                                    DEBTOR#<id>, CLAIM#<id>, ... later
    GSI1PK  FIRM#<firm_id>          the by-firm listing. Sparse: only this
    GSI1SK  <createdAt>#<id>        item carries them, one entry per case.

    NO GSI2 KEYS. The by-assignee index is fed by the assignment items below,
    which is what makes it sparse in the opposite direction — a case with no
    assignees simply is not in it.

    The pins are stored only when present — the same absent-means-absent rule
    the job record's `failure`/`result` follow, so an unpinned (floating) case
    row looks exactly as it did before assembly existed.
    """
    item: dict[str, object] = {
        "PK": partition_key(case.id),
        "SK": "META",
        "GSI1PK": firm_key(case.firm_id),
        "GSI1SK": listing_sort_key(case.created_at, case.id),
        "id": case.id,
        "firmId": case.firm_id,
        "createdBy": case.created_by,
        "chapter": case.chapter,
        "district": case.district,
        "status": case.status,
        "createdAt": case.created_at,
        "updatedAt": case.updated_at,
    }
    # The registry reference is stored only when present — a row written
    # before the registry existed carries the typed district alone, and the
    # absent-means-absent rule keeps it readable as exactly what it was.
    if case.court is not None:
        item["court"] = case.court
    if case.division is not None:
        item["division"] = case.division
    if case.form_revisions is not None:
        item["formRevisions"] = dict(case.form_revisions)
    if case.constants_set_id is not None:
        item["constantsSetId"] = case.constants_set_id
    if case.exemption_set is not None:
        item["exemptionSet"] = case.exemption_set
    if case.filed_at is not None:
        item["filedAt"] = case.filed_at
    if case.meeting_341_at is not None:
        item["meeting341At"] = case.meeting_341_at
    # The lifecycle's additions (#355), absent-means-absent like the rest.
    for name, value in _lifecycle_attributes(case).items():
        if value is not None:
            item[name] = value
    # THE NOTICE MATCHER'S KEY (ADR 0024 PR 8, for #369): the case number
    # read into its parts with the court in front (`case_numbers`), derived
    # here from the two facts it is made of — so every writer, the filing
    # worker, a hand-back and a person's PATCH alike, stores it, and it can
    # never describe a number the record no longer carries. Absent when the
    # number cannot be read whole. Stored only: it is never on the wire and
    # `case_from_item` ignores it.
    key = case_number_key(case.court, case.case_number)
    if key is not None:
        item[CASE_NUMBER_KEY_ATTRIBUTE] = key
    return item


CASE_NUMBER_KEY_ATTRIBUTE = "caseNumberKey"


def _lifecycle_attributes(case: Case) -> dict[str, str | None]:
    """The #355 attributes under their stored (and wire) names — one table,
    so `case_item`, `case_from_item` and `case_json` cannot spell one
    differently."""
    return {
        stored: getattr(case, attribute)
        for stored, attribute in _LIFECYCLE_FIELDS.items()
    }


_LIFECYCLE_FIELDS: Mapping[str, str] = {
    "caseNumber": "case_number",
    "judge": "judge",
    "trustee": "trustee",
    "officeFileNumber": "office_file_number",
    "archivedAt": "archived_at",
    "archivedBy": "archived_by",
    "deletedAt": "deleted_at",
    "deletedBy": "deleted_by",
}


def case_from_item(item: Mapping[str, object]) -> Case:
    """Inverse of case_item. Raises ValidationError on an item this service
    did not write — a corrupt row should fail loudly here rather than become
    a half-populated Case that reaches a caller.

    `firmId` IS REQUIRED, with no fallback to the old `ownerPrincipal`. A row
    written before firms existed has no firm, and the tempting reading —
    "treat the old owner as the firm" — would put a Cognito subject where a
    firm id goes and quietly build a one-person tenant whose id is somebody's
    identity. Loud is right: those rows are dev probe data, and
    wiping the local Postgres is the answer.
    """
    try:
        raw_revisions = item.get("formRevisions")
        form_revisions = (
            {str(series): str(pin) for series, pin in raw_revisions.items()}
            if isinstance(raw_revisions, Mapping)
            else None
        )
        raw_constants = item.get("constantsSetId")
        raw_exemption_set = item.get("exemptionSet")
        raw_filed_at = item.get("filedAt")
        raw_meeting_341_at = item.get("meeting341At")
        raw_court = item.get("court")
        raw_division = item.get("division")
        chapter = item["chapter"]
        if not isinstance(chapter, (int, str)):
            raise ValueError(f"chapter is {chapter!r}")
        return Case(
            id=str(item["id"]),
            firm_id=str(item["firmId"]),
            created_by=str(item["createdBy"]),
            chapter=int(chapter),
            district=str(item["district"]),
            status=str(item["status"]),
            created_at=str(item["createdAt"]),
            updated_at=str(item["updatedAt"]),
            # Tolerated-absent, deliberately: the legacy row IS a real state.
            court=str(raw_court) if raw_court is not None else None,
            division=str(raw_division) if raw_division is not None else None,
            form_revisions=form_revisions,
            constants_set_id=str(raw_constants) if raw_constants is not None else None,
            exemption_set=(
                str(raw_exemption_set) if raw_exemption_set is not None else None
            ),
            filed_at=str(raw_filed_at) if raw_filed_at is not None else None,
            meeting_341_at=(
                str(raw_meeting_341_at) if raw_meeting_341_at is not None else None
            ),
            # Every lifecycle attribute is an optional string.
            **{
                attribute: str(item[stored])
                for stored, attribute in _LIFECYCLE_FIELDS.items()
                if item.get(stored) is not None
            },
        )
    except (KeyError, ValueError) as error:
        raise ValidationError(f"stored case item is malformed: {error}") from error


def assignment_sort_key(subject: str) -> str:
    return f"ASSIGNEE#{subject}"


def assignment_item(assignment: CaseAssignment) -> dict[str, str | int]:
    """The exact stored item shape for a case assignment.

    PK      CASE#<case_id>              the case's own partition, so reading a
    SK      ASSIGNEE#<subject>          case and "am I linked to it" is one
                                        BatchGetItem rather than two queries
    GSI2PK  ASSIGNEE#<subject>          the by-assignee listing
    GSI2SK  <caseCreatedAt>#<case_id>   the CASE's timestamp — see the entity

    The projection is ALL, so a query on by-assignee returns these rows in
    full. They are not cases: the store reads the ids out of them and fetches
    the case records. Projecting the case onto the assignment instead would be
    a copy that goes stale the moment a district changes.
    """
    return {
        "PK": partition_key(assignment.case_id),
        "SK": assignment_sort_key(assignment.subject),
        "GSI2PK": assignee_key(assignment.subject),
        "GSI2SK": listing_sort_key(assignment.case_created_at, assignment.case_id),
        "caseId": assignment.case_id,
        "subject": assignment.subject,
        "caseCreatedAt": assignment.case_created_at,
        "assignedAt": assignment.assigned_at,
        "assignedBy": assignment.assigned_by,
    }


def assignment_from_item(item: Mapping[str, str | int]) -> CaseAssignment:
    try:
        return CaseAssignment(
            case_id=str(item["caseId"]),
            subject=str(item["subject"]),
            case_created_at=str(item["caseCreatedAt"]),
            assigned_at=str(item["assignedAt"]),
            assigned_by=str(item["assignedBy"]),
        )
    except KeyError as error:
        raise ValidationError(
            f"stored case assignment item is malformed: {error}"
        ) from error


def case_json(case: Case) -> dict[str, object]:
    """The API representation.

    `firmId` is absent because every caller who can see this case is in that
    firm by construction, so it would echo their own tenant id back at them.

    `createdBy` IS present, and it is new. It was absent when it was
    `ownerPrincipal` — a single-owner model made it the caller's own subject
    and therefore worthless — but with several colleagues on one matter "who
    opened this" is a thing the case list has to show, and the subject is what
    the firm's own staff list is keyed by (core/firms.firm_user_json), so the
    client can resolve it to a name without a second endpoint.
    """
    body: dict[str, object] = {
        "id": case.id,
        "createdBy": case.created_by,
        "chapter": case.chapter,
        "district": case.district,
        "status": case.status,
        "createdAt": case.created_at,
        "updatedAt": case.updated_at,
    }
    # The registry reference, absent on a row written before it existed —
    # which is how a client learns the case still needs a court chosen.
    if case.court is not None:
        body["court"] = case.court
    if case.division is not None:
        body["division"] = case.division
    # Present only once packet assembly has pinned the case — absent, not
    # null, before that (the failure/result rule in core/jobs.job_json). The
    # client renders which printed revisions the packet used; it never sends
    # these back (parse_case_update does not accept them).
    if case.form_revisions is not None:
        body["formRevisions"] = dict(case.form_revisions)
    if case.constants_set_id is not None:
        body["constantsSetId"] = case.constants_set_id
    # Absent until chosen, like the pins — `PATCH /v1/cases/<id>` with
    # `exemption_set` is the one writer (issue #346).
    if case.exemption_set is not None:
        body["exemptionSet"] = case.exemption_set
    # The deadline anchors (issue 14.6 / #358): absent until recorded, and
    # `PATCH /v1/cases/<id>` with `filed_at` / `meeting_341_at` (a date, or
    # null to clear) is the one writer.
    if case.filed_at is not None:
        body["filedAt"] = case.filed_at
    if case.meeting_341_at is not None:
        body["meeting341At"] = case.meeting_341_at
    # The lifecycle (#355): the docket facts and the
    # archive stamp, each absent until set. The deletion stamp never
    # reaches the wire — a deleted case is not served at all.
    for name, value in _lifecycle_attributes(case).items():
        if value is not None and name not in ("deletedAt", "deletedBy"):
            body[name] = value
    return body


def lifecycle_sort_key(recorded_at: str) -> str:
    return f"LIFECYCLE#{recorded_at}"


_EVENT_OPTIONAL = (
    ("fromStatus", "from_status"),
    ("toStatus", "to_status"),
    ("chapter", "chapter"),
    ("filingId", "filing_id"),
    ("fromChapter", "from_chapter"),
    ("toChapter", "to_chapter"),
)


def lifecycle_event_json(event: LifecycleEvent) -> dict[str, object]:
    """The wire shape, and the stored one without its keys."""
    body: dict[str, object] = {
        "kind": event.kind,
        "effectiveOn": event.effective_on,
        "recordedAt": event.recorded_at,
        "recordedBy": event.recorded_by,
        "provenance": event.provenance,
    }
    for name, attribute in _EVENT_OPTIONAL:
        value = getattr(event, attribute)
        if value is not None:
            body[name] = value
    return body


def lifecycle_event_item(event: LifecycleEvent) -> dict[str, object]:
    """The stored shape of one lifecycle event (ADR 0027).

    PK  CASE#<case_id>               the case's own partition, oldest first
    SK  LIFECYCLE#<recordedAt>
    """
    return {
        "PK": partition_key(event.case_id),
        "SK": lifecycle_sort_key(event.recorded_at),
        "caseId": event.case_id,
        **lifecycle_event_json(event),
    }


def lifecycle_event_from_item(item: Mapping[str, object]) -> LifecycleEvent:
    try:
        optional: dict[str, object] = {
            attribute: item.get(name) for name, attribute in _EVENT_OPTIONAL
        }
        for attribute in ("chapter", "from_chapter", "to_chapter"):
            value = optional[attribute]
            optional[attribute] = None if value is None else int(str(value))
        for attribute in ("from_status", "to_status", "filing_id"):
            value = optional[attribute]
            optional[attribute] = None if value is None else str(value)
        kind = str(item["kind"])
        provenance = str(item["provenance"])
        if kind not in LIFECYCLE_KINDS or provenance not in PROVENANCES:
            raise ValidationError(
                f"stored lifecycle event is malformed: {kind}/{provenance}"
            )
        return LifecycleEvent(
            case_id=str(item["caseId"]),
            kind=kind,
            effective_on=str(item["effectiveOn"]),
            recorded_at=str(item["recordedAt"]),
            recorded_by=str(item["recordedBy"]),
            provenance=provenance,
            **optional,  # type: ignore[arg-type]
        )
    except (KeyError, ValueError) as error:
        raise ValidationError(
            f"stored lifecycle event is malformed: {error}"
        ) from error


def petition_chapter(history: Sequence[LifecycleEvent]) -> int | None:
    """The chapter the case was filed under: the chapter on its first
    `filed` event. None before filing. It never changes."""
    for event in history:
        if event.kind == STATUS_EVENT and event.to_status == FILED:
            return event.chapter
    return None


def chapter_periods(history: Sequence[LifecycleEvent]) -> tuple[ChapterPeriod, ...]:
    """Which chapter, from when to when — derived from the events, oldest
    first. The first period opens on the petition (the first `filed`
    event); each conversion closes the open period and opens the next.
    Dismissal, discharge and closing end no period: only a conversion
    changes the chapter. Before filing there are none — the chapter is a
    preparation choice until then (ADR 0027)."""
    periods: list[ChapterPeriod] = []
    for event in history:
        if not periods:
            if (
                event.kind == STATUS_EVENT
                and event.to_status == FILED
                and event.chapter
            ):
                periods.append(ChapterPeriod(event.chapter, event.effective_on))
        elif event.kind == CONVERSION_EVENT and event.to_chapter is not None:
            periods[-1] = replace(periods[-1], end=event.effective_on)
            periods.append(ChapterPeriod(event.to_chapter, event.effective_on))
    return tuple(periods)


def parse_list_limit(raw: str | None) -> int:
    if raw is None or raw == "":
        return DEFAULT_LIST_LIMIT
    try:
        limit = int(raw)
    except ValueError as error:
        raise ValidationError("limit must be a number") from error
    if limit < 1 or limit > MAX_LIST_LIMIT:
        raise ValidationError(f"limit must be between 1 and {MAX_LIST_LIMIT}")
    return limit


# The two listing indexes, and which one a caller reads depends on their
# permissions (core/access.Accessor.sees_every_case). A cursor names the index
# it was minted against for the reason the infra module's comment gives from
# the other side: the two return DIFFERENT SETS, so a start key from one is
# meaningless against the other.
#
# The failure this prevents is quiet. Flip a user's `access_all_cases` between
# two pages and, without the tag, page two resumes a by-assignee scan position
# inside a by-firm query: the store accepts the key, returns whatever sorts
# after it, and the user silently never sees the cases in between. With the
# tag it is a 400 and the client starts the listing again — which is the
# correct answer, because their listing genuinely changed.
INDEX_BY_FIRM = "by-firm"
INDEX_BY_ASSIGNEE = "by-assignee"
# A client's cases (ADR 0022), fed by debtor items that carry a `client_id`.
# Never paginated through a cursor — a person has a handful of matters — so
# it takes no part in the cursor tagging above.
INDEX_BY_CLIENT = "by-client"


def listing_cursor_tag(index: str, *, archived: bool) -> str:
    """The tag a listing cursor carries: its index AND its view (#355). The
    archive and the working list read the same index, so a cursor from one
    would resume the other at a position in a different set — the same quiet
    skip the index tag exists to refuse."""
    return f"{index}:archived" if archived else index


# A whole-record write raced a status move (`CaseStore.update`'s
# `expected_status`). 409: the request was fine, the case moved underneath it.
STATUS_MOVED = "This case's status changed since it was read — reload it and try again."


def encode_cursor(key: Mapping[str, str], *, index: str) -> str:
    """Opaque pagination cursor. Base64 rather than the raw key so the client
    cannot come to depend on the table's attribute names.

    Opaque, NOT signed. A caller can decode and rewrite one, and that buys
    them nothing: the start key only chooses where a query begins, and the
    query itself is already pinned to their own firm or their own subject. It
    is not an authorization token and must never become one.
    """
    payload = {"i": index, "k": dict(sorted(key.items()))}
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True)
    return base64.urlsafe_b64encode(raw.encode()).decode()


def decode_cursor(cursor: str, *, index: str) -> dict[str, str]:
    """Inverse of encode_cursor, rejecting anything this service did not mint
    and anything minted against a different index.

    The value is attacker-controlled and goes on to become a query's
    keyset start, so it is validated to a flat string map here rather
    than passed through — an unchecked dict would let a caller shape the
    query's start key.
    """
    try:
        raw = base64.urlsafe_b64decode(cursor.encode())
        decoded = json.loads(raw)
    except (ValueError, binascii.Error) as error:
        raise ValidationError("cursor is not valid") from error
    if not isinstance(decoded, dict) or decoded.get("i") != index:
        # One message for both failures. "That cursor is for the other index"
        # would tell a caller something about how their own permissions are
        # evaluated, and the client's action is the same either way: start the
        # listing again.
        raise ValidationError("cursor is not valid")
    key = decoded.get("k")
    if not isinstance(key, dict) or not all(
        isinstance(name, str) and isinstance(value, str) for name, value in key.items()
    ):
        raise ValidationError("cursor is not valid")
    return key
