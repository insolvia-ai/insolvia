"""Every seeded persona against the deployed API: one allowed and one refused
call per feature its defaults decide (`insolvia_core.firms.default_permissions`).

The rules themselves are pinned in the unit tier (tests/unit — the route
tests per feature, `test_firm_routes.py` for administration). What this file
proves is the WIRING: real firm rows the seeder wrote, real subjects from the
pool, and the API reading both the way the unit tier assumes. One call each,
on purpose — a second probe of the same rule here would re-test the rule.

Writes go to the suite's scratch case only (conftest.py's scratch
discipline); fixture cases are read.
"""

from __future__ import annotations

from typing import Any

import pytest

from tests.integration.conftest import Api


def _persona(people: dict[str, dict[str, Any]], handle: str) -> None:
    if handle not in people:
        pytest.skip(f"no '{handle}' in this target's seed")


def _opened_by(fixture: dict[str, Any], handle: str) -> list[dict[str, Any]]:
    return [e for e in fixture.get("cases") or [] if e.get("openedBy") == handle]


def _case_ids(api: Api) -> list[str]:
    return [c["id"] for c in api.get("/v1/cases", limit="50")["cases"]]


# ── admin ──────────────────────────────────────────────────────────


def test_admin_administers_the_firm(admin: Api) -> None:
    assert admin.get("/v1/firm/users")["users"]


# ── paralegal: case work, on the cases it is linked to ─────────────


def test_paralegal_sees_only_the_case_it_opened(
    as_user, admin: Api, people: dict[str, dict[str, Any]], fixture: dict[str, Any]
) -> None:
    _persona(people, "paralegal")
    opened = _opened_by(fixture, "paralegal")
    if not opened:
        pytest.skip("this target's seed links the paralegal to no case")
    paralegal = as_user("paralegal")

    own = _case_ids(paralegal)
    assert len(own) == len(opened), "the paralegal should list exactly its own cases"
    assert paralegal.get(f"/v1/cases/{own[0]}")["id"] == own[0]

    # A colleague's case in the same firm answers 404, not 403 (ADR 0009).
    others = [c for c in _case_ids(admin) if c not in own]
    assert others, "the admin should see cases the paralegal does not"
    paralegal.get(f"/v1/cases/{others[0]}", expect=404)


def test_paralegal_is_refused_firm_administration(
    as_user, people: dict[str, dict[str, Any]]
) -> None:
    _persona(people, "paralegal")
    as_user("paralegal").get("/v1/firm/users", expect=403)


# ── staff: cases view-only, documents add-edit, notes hidden ───────


def test_staff_reads_a_case_but_may_not_change_it(
    as_user, people: dict[str, dict[str, Any]], scratch_case: dict[str, Any]
) -> None:
    _persona(people, "staff")
    staff = as_user("staff")
    case_id = scratch_case["id"]

    assert staff.get(f"/v1/cases/{case_id}")["id"] == case_id
    staff.patch(f"/v1/cases/{case_id}", {"chapter": 13}, expect=403)


def test_staff_adds_a_document(
    as_user, admin: Api, people: dict[str, dict[str, Any]], scratch_case: dict[str, Any]
) -> None:
    _persona(people, "staff")
    case_id = scratch_case["id"]
    created = as_user("staff").post(
        f"/v1/cases/{case_id}/documents",
        {
            "kind": "other",
            "fileName": "staff-probe.pdf",
            "contentType": "application/pdf",
            "byteSize": 16,
        },
    )
    admin.delete(
        f"/v1/cases/{case_id}/documents/{created['document']['id']}",
        expect=(204, 404),
    )


def test_staff_does_not_see_notes(
    as_user, people: dict[str, dict[str, Any]], scratch_case: dict[str, Any]
) -> None:
    _persona(people, "staff")
    staff = as_user("staff")
    staff.get(f"/v1/cases/{scratch_case['id']}/notes", expect=403)
    staff.get("/v1/firm/users", expect=403)


# ── outsider: another firm's admin ─────────────────────────────────


def test_outsider_administers_its_own_firm_and_not_ours(
    as_user, admin: Api, people: dict[str, dict[str, Any]], scratch_case: dict[str, Any]
) -> None:
    _persona(people, "outsider")
    outsider = as_user("outsider")

    theirs = {u["email"] for u in outsider.get("/v1/firm/users")["users"]}
    ours = {u["email"] for u in admin.get("/v1/firm/users")["users"]}
    assert people["outsider"]["email"] in theirs
    assert not theirs & ours

    outsider.get(f"/v1/cases/{scratch_case['id']}", expect=404)
    assert set(_case_ids(outsider)).isdisjoint(_case_ids(admin))
