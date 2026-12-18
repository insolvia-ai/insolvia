"""The case lifecycle as data (issue 14.3 / #355): intake to closed and its moves,
the post-filing docket facts, the history row a move writes, archive and
soft delete in both stores, and copy-case's provenance.

Route-level behaviour — who may do each, what the API answers — is
services/api's test_case_lifecycle_routes.py; this file pins the domain rule.
"""

from __future__ import annotations

from dataclasses import replace

import pytest
from insolvia_core.access import Accessor, may_see_case
from insolvia_core.case_copy import copy_case
from insolvia_core.case_entities import CaseEntity
from insolvia_core.cases import (
    STATUSES,
    TRANSITIONS,
    Case,
    ChapterPeriod,
    LifecycleEvent,
    apply_changes,
    case_from_item,
    case_item,
    case_json,
    chapter_periods,
    create_case,
    deletion_refusal,
    is_filed,
    lifecycle_event,
    lifecycle_event_from_item,
    lifecycle_event_item,
    mark_deleted,
    parse_case_creation,
    parse_case_update,
    petition_chapter,
    set_archived,
)
from insolvia_core.creditors import CREDITOR, CreditorBody
from insolvia_core.debtors import Debtor
from insolvia_core.errors import ConflictError, FieldValidationError, ValidationError
from insolvia_core.firms import Firm, FirmUser
from insolvia_core.portal_access import public_status_from_case_item
from insolvia_core.provenance import ProvenanceEntry, parse_provenance, provenance_json

from tests.unit.backends import BACKENDS, case_stores

FIRM = "00000000-0000-4000-8000-00000000f18a"
ALICE = "00000000-0000-4000-8000-00000000a11c"
CLIENT_A = "00000000-0000-4000-8000-0000000c11a0"
OPENING = {"chapter": 7, "court": "flmb", "division": "tampa", "client_ids": [CLIENT_A]}
FILING = {"status": "filed", "filed_at": "2026-09-01", "case_number": "8:26-bk-01234"}


def a_case(**overrides: object) -> Case:
    case, _ = create_case(parse_case_creation(OPENING), firm_id=FIRM, created_by=ALICE)
    return replace(case, **overrides)  # type: ignore[arg-type]


def moved(case: Case, payload: dict[str, object]) -> Case:
    return apply_changes(case, parse_case_update(payload))


def admin() -> Accessor:
    firm = Firm(
        id=FIRM, name="Example", status="active", created_at="t", updated_at="t"
    )
    user = FirmUser(
        firm_id=FIRM,
        subject=ALICE,
        email="alice@example.test",
        first_name="Alice",
        last_name="Example",
        role="attorney",
        is_admin=True,
        access_all_cases=False,
        permissions={},
        status="active",
        created_at="t",
        updated_at="t",
    )
    return Accessor(firm=firm, user=user)


# ── Opening a case: always retained ─────────────────────────────────


@pytest.mark.parametrize("asked", ["prospect", "filed", "ready_to_file"])
def test_a_case_opens_retained_whatever_the_body_asks(asked):
    # Status is not a creation field: the funnel before retention is the
    # client's (firm_clients.PROSPECT_STAGES), and a case is not born filed.
    case, _ = create_case(
        parse_case_creation({**OPENING, "status": asked}),
        firm_id=FIRM,
        created_by=ALICE,
    )
    assert case.status == "intake"


def test_prospect_is_not_a_case_status():
    assert "prospect" not in STATUSES
    with pytest.raises(FieldValidationError):
        parse_case_update({"status": "prospect"})


# ── Intake to closed ───────────────────────────────────────────────


def test_a_case_moves_from_intake_to_filed_and_closed():
    case = a_case()
    for payload in (
        {"status": "ready_to_file"},
        {**FILING, "judge": "Hon. Example Judge", "trustee": "Example Trustee"},
        {"meeting_341_at": "2026-10-05", "office_file_number": "F-1001"},
        {"status": "discharged"},
        {"status": "closed"},
    ):
        case = moved(case, payload)
    assert case.status == "closed"
    assert (case.case_number, case.judge, case.trustee, case.office_file_number) == (
        "8:26-bk-01234",
        "Hon. Example Judge",
        "Example Trustee",
        "F-1001",
    )
    assert (case.filed_at, case.meeting_341_at) == ("2026-09-01", "2026-10-05")


@pytest.mark.parametrize(
    ("start", "to"),
    [
        (start, to)
        for start in STATUSES
        for to in STATUSES
        if to != start and to not in TRANSITIONS[start]
    ],
)
def test_a_move_off_the_map_is_refused(start, to):
    case = a_case(status=start, filed_at="2026-09-01", case_number="8:26-bk-01234")
    with pytest.raises(ConflictError):
        moved(case, {"status": to})


def test_a_filed_case_never_returns_to_preparation():
    case = moved(a_case(), FILING)
    with pytest.raises(ConflictError, match="amendment"):
        moved(case, {"status": "ready_to_file"})


def test_a_closed_case_is_reopened_as_filed():
    case = a_case(status="closed", filed_at="2026-09-01", case_number="8:26-bk-1")
    assert moved(case, {"status": "filed"}).status == "filed"


@pytest.mark.parametrize(
    ("payload", "missing"),
    [
        ({"status": "filed"}, {"filed_at", "case_number"}),
        ({"status": "filed", "filed_at": "2026-09-01"}, {"case_number"}),
        ({"status": "filed", "case_number": "8:26-bk-1"}, {"filed_at"}),
    ],
)
def test_filing_needs_the_date_and_the_case_number(payload, missing):
    with pytest.raises(FieldValidationError) as caught:
        moved(a_case(status="ready_to_file"), payload)
    assert set(caught.value.fields) == missing


@pytest.mark.parametrize("cleared", ["filed_at", "case_number"])
def test_a_filed_case_keeps_its_anchors(cleared):
    case = moved(a_case(), FILING)
    with pytest.raises(FieldValidationError) as caught:
        moved(case, {cleared: None})
    assert set(caught.value.fields) == {cleared}


def test_a_case_filed_before_the_rule_still_takes_other_edits():
    legacy = a_case(status="filed")
    assert moved(legacy, {"meeting_341_at": "2026-10-05"}).meeting_341_at


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"case_number": "x" * 41}, "case_number"),
        ({"judge": 7}, "judge"),
        ({"trustee": "two\nlines"}, "trustee"),
    ],
)
def test_the_docket_facts_are_single_lines_of_bounded_text(payload, field):
    with pytest.raises(FieldValidationError) as caught:
        parse_case_update(payload)
    assert set(caught.value.fields) == {field}


def test_a_blank_docket_fact_clears_it():
    case = moved(a_case(), {"judge": "Hon. Example"})
    assert moved(case, {"judge": ""}).judge is None


@pytest.mark.parametrize("status", sorted(STATUSES))
def test_filed_means_on_the_docket_whatever_happened_since(status):
    assert is_filed(status) == (
        status in {"filed", "discharged", "dismissed", "closed"}
    )


# ── The history ────────────────────────────────────────────────────


def test_a_move_writes_an_event_and_an_edit_does_not():
    before = a_case()
    ready = moved(before, {"status": "ready_to_file"})
    event = lifecycle_event(before, ready, history=(), recorded_by=ALICE)
    assert event is not None
    assert (event.kind, event.provenance) == ("status", "manual")
    assert (event.from_status, event.to_status) == ("intake", "ready_to_file")
    assert event.recorded_at == ready.updated_at
    assert event.effective_on == ready.updated_at[:10]
    assert event.chapter == before.chapter
    edit = moved(ready, {"judge": "X"})
    assert lifecycle_event(ready, edit, history=(), recorded_by=ALICE) is None


def _filed(before: Case, filed_at: str = "2026-03-02") -> tuple[Case, LifecycleEvent]:
    after = moved(
        before, {"status": "filed", "filed_at": filed_at, "case_number": "8:26-bk-1"}
    )
    event = lifecycle_event(before, after, history=(), recorded_by=ALICE)
    assert event is not None
    return after, event


def test_the_filed_event_carries_the_petition_date_and_chapter():
    case, event = _filed(a_case())
    assert event.effective_on == "2026-03-02"
    assert petition_chapter([event]) == case.chapter
    assert chapter_periods([event]) == (ChapterPeriod(case.chapter, "2026-03-02"),)


def test_an_event_is_recorded_after_the_latest_one():
    case, event = _filed(a_case())
    dismissed = replace(
        moved(case, {"status": "dismissed"}), updated_at=event.recorded_at
    )
    with pytest.raises(ConflictError):
        lifecycle_event(case, dismissed, history=[event], recorded_by=ALICE)


def test_after_filing_an_event_takes_effect_no_earlier_than_the_petition():
    # Filed with a petition date after the day the dismissal is recorded.
    case, event = _filed(a_case(), filed_at="2999-01-01")
    with pytest.raises(FieldValidationError):
        lifecycle_event(
            case,
            moved(case, {"status": "dismissed"}),
            history=[event],
            recorded_by=ALICE,
        )


def test_periods_are_derived_from_the_petition_and_each_conversion():
    def event(kind: str, on: str, **more: object) -> LifecycleEvent:
        return LifecycleEvent(
            case_id="c",
            kind=kind,
            effective_on=on,
            recorded_at=f"{on}T00:00:00Z",
            recorded_by=ALICE,
            provenance="manual",
            **more,  # type: ignore[arg-type]
        )

    history = [
        event(
            "status",
            "2026-01-05",
            from_status="intake",
            to_status="ready_to_file",
            chapter=7,
        ),
        event(
            "status",
            "2026-02-01",
            from_status="ready_to_file",
            to_status="filed",
            chapter=13,
        ),
        event("conversion", "2026-06-10", from_chapter=13, to_chapter=7),
        event(
            "status",
            "2026-08-01",
            from_status="filed",
            to_status="discharged",
            chapter=7,
        ),
    ]
    assert petition_chapter(history) == 13
    assert chapter_periods(history) == (
        ChapterPeriod(13, "2026-02-01", "2026-06-10"),
        ChapterPeriod(7, "2026-06-10"),
    )
    assert chapter_periods(history[:1]) == ()
    assert petition_chapter(history[:1]) is None


def test_the_event_round_trips():
    before = a_case()
    event = lifecycle_event(
        before,
        moved(before, {"status": "ready_to_file"}),
        history=(),
        recorded_by=ALICE,
    )
    assert event is not None
    item = lifecycle_event_item(event)
    assert item["SK"] == f"LIFECYCLE#{event.recorded_at}"
    assert lifecycle_event_from_item(item) == event
    with pytest.raises(ValidationError):
        lifecycle_event_from_item({"caseId": "x"})


# ── The stored shape ───────────────────────────────────────────────


def test_the_lifecycle_round_trips_the_item_and_reaches_the_wire():
    case = set_archived(
        moved(
            a_case(),
            {**FILING, "judge": "J", "trustee": "T", "office_file_number": "F"},
        ),
        archived=True,
        by=ALICE,
    )
    assert case_from_item(case_item(case)) == case
    body = case_json(case)
    assert body["caseNumber"] == "8:26-bk-01234"
    assert body["archivedBy"] == ALICE
    assert "archivedAt" in body


def test_a_row_written_before_the_lifecycle_reads_with_none_of_it():
    item = case_item(a_case())
    assert "caseNumber" not in item
    assert "archivedAt" not in item
    assert case_from_item(item).case_number is None


def test_the_deletion_stamp_never_reaches_the_wire():
    body = case_json(mark_deleted(a_case(), by=ALICE))
    assert "deletedAt" not in body
    assert "deletedBy" not in body


# ── Archive and delete ─────────────────────────────────────────────


@pytest.fixture(params=BACKENDS)
def store(request):
    return case_stores(request)[0]


def test_archiving_twice_keeps_the_first_stamp_and_restoring_clears_it():
    first = set_archived(a_case(), archived=True, by=ALICE)
    assert set_archived(first, archived=True, by="someone-else") == first
    restored = set_archived(first, archived=False, by=ALICE)
    assert (restored.archived_at, restored.archived_by) == (None, None)


@pytest.mark.parametrize("status", sorted(STATUSES))
def test_only_a_case_that_never_reached_the_court_may_be_deleted(status):
    refused = deletion_refusal(a_case(status=status)) is not None
    assert refused == is_filed(status)


def test_a_deleted_case_is_invisible_to_everyone():
    case = mark_deleted(a_case(), by=ALICE)
    assert may_see_case(admin(), case, assigned=True) is False
    assert public_status_from_case_item(case_item(case), firm_id=FIRM) is None


def test_the_working_list_and_the_archive_are_two_views_a_deleted_case_neither(store):
    cases = []
    for _ in range(5):
        case, assignment = create_case(
            parse_case_creation(OPENING), firm_id=FIRM, created_by=ALICE
        )
        store.create(case, assignment)
        cases.append(case)
    store.update(set_archived(cases[0], archived=True, by=ALICE))
    store.update(set_archived(cases[1], archived=True, by=ALICE))
    store.update(mark_deleted(cases[2], by=ALICE))

    working = store.list_for_accessor(admin(), limit=10, cursor=None)
    archive = store.list_for_accessor(admin(), limit=10, cursor=None, archived=True)
    assert {c.id for c in working.cases} == {cases[3].id, cases[4].id}
    assert {c.id for c in archive.cases} == {cases[0].id, cases[1].id}
    assert store.get(cases[2].id, accessor=admin()) is None


def test_a_cursor_from_the_archive_is_refused_by_the_working_list(store):
    for _ in range(3):
        case, assignment = create_case(
            parse_case_creation(OPENING), firm_id=FIRM, created_by=ALICE
        )
        store.create(case, assignment)
        store.update(set_archived(case, archived=True, by=ALICE))
    page = store.list_for_accessor(admin(), limit=1, cursor=None, archived=True)
    assert page.next_cursor is not None
    with pytest.raises(ValidationError):
        store.list_for_accessor(admin(), limit=1, cursor=page.next_cursor)


def test_a_write_read_before_a_status_move_is_refused(store):
    case, assignment = create_case(
        parse_case_creation(OPENING), firm_id=FIRM, created_by=ALICE
    )
    store.create(case, assignment)
    store.update(moved(case, {"status": "ready_to_file"}), expected_status="intake")
    with pytest.raises(ConflictError):
        store.update(moved(case, {"judge": "J"}), expected_status="intake")


def test_the_store_keeps_the_history_with_the_write(store):
    case, assignment = create_case(
        parse_case_creation(OPENING), firm_id=FIRM, created_by=ALICE
    )
    store.create(case, assignment)
    after = moved(case, {"status": "ready_to_file"})
    store.update(
        after,
        expected_status="intake",
        event=lifecycle_event(case, after, history=(), recorded_by=ALICE),
    )
    assert [e.to_status for e in store.lifecycle(case.id)] == ["ready_to_file"]


# ── Copy case ──────────────────────────────────────────────────────


def test_a_copy_is_a_new_retained_case_and_every_value_names_its_source():
    source = moved(a_case(exemption_set="federal"), {**FILING, "judge": "J"})
    staff = ProvenanceEntry(source="staff_typed")
    confirmed = ProvenanceEntry(
        source="ai_extracted",
        confirmed_by=ALICE,
        confirmed_at="2026-09-01T00:00:00.000000Z",
        document_id="doc-1",
    )
    debtor = Debtor(
        id="d1",
        case_id=source.id,
        filing_role="debtor_1",
        created_at="2026-08-01T00:00:00.000000Z",
        updated_at="2026-08-01T00:00:00.000000Z",
        email="a@example.test",
        provenance={"email": staff},
        client_id=CLIENT_A,
        case_created_at=source.created_at,
    )
    creditor = CaseEntity(
        kind=CREDITOR,
        id="c1",
        case_id=source.id,
        created_at="2026-08-02T00:00:00.000000Z",
        updated_at="2026-08-02T00:00:00.000000Z",
        body=CreditorBody(name="Example Bank"),
        provenance={"name": confirmed},
        amended=True,
    )

    copy = copy_case(source, created_by=ALICE, debtors=[debtor], entities=[creditor])

    assert copy.case.id != source.id
    assert (copy.case.status, copy.case.chapter, copy.case.court) == (
        "intake",
        source.chapter,
        source.court,
    )
    assert copy.case.exemption_set == "federal"
    assert (copy.case.filed_at, copy.case.case_number, copy.case.judge) == (None,) * 3
    assert copy.assignment.subject == ALICE
    (copied_debtor,) = copy.debtors
    assert copied_debtor.id == "d1"
    assert copied_debtor.case_id == copy.case.id
    assert copied_debtor.client_id == CLIENT_A
    assert copied_debtor.case_created_at == copy.case.created_at
    assert copied_debtor.provenance["email"] == replace(
        staff, copied_from_case_id=source.id
    )
    (copied,) = copy.entities
    assert (copied.id, copied.case_id, copied.amended) == ("c1", copy.case.id, False)
    assert copied.created_at == creditor.created_at
    # The original origin survives — confirmed by a person, from a document.
    assert copied.provenance["name"] == replace(
        confirmed, copied_from_case_id=source.id
    )


def test_the_copy_marker_round_trips_the_provenance_wire():
    entry = ProvenanceEntry(source="staff_typed", copied_from_case_id="case-1")
    assert parse_provenance(provenance_json({"name": entry})) == {"name": entry}
    with pytest.raises(FieldValidationError):
        parse_provenance({"name": {"source": "staff_typed", "copied_from_case_id": 7}})


def test_a_page_is_full_however_many_archived_cases_sit_between(store):
    cases = []
    for _ in range(4):
        case, assignment = create_case(
            parse_case_creation(OPENING), firm_id=FIRM, created_by=ALICE
        )
        store.create(case, assignment)
        cases.append(case)
    # The two newest are archived: the first page still holds two live cases.
    for case in cases[2:]:
        store.update(set_archived(case, archived=True, by=ALICE))

    page = store.list_for_accessor(admin(), limit=2, cursor=None)

    assert [c.id for c in page.cases] == [cases[1].id, cases[0].id]
    assert page.next_cursor is None
