"""The client principal (ADR 0023), from outside the process.

The unit tier proves disjointness over the whole URL map against memory
stores. This proves it against the DEPLOYED configuration — a real access
token minted by the real pool through the PORTAL's app client, for the client
the seed gave portal access — which is the one thing a mis-published
`/insolvia/<env>/api/auth-portal-client-id` (or none at all) would break:

  - the seeded client's portal token reaches /v1/portal/me — the firm's name
    — and 401s on /v1/me;
  - access is keyed to the client record (#501): /v1/portal/cases lists every
    seeded case of theirs except the hidden one, which answers 404, and the
    joint case they hold the shared login for carries both debtor roles;
  - a staff token 401s on /v1/portal/me;
  - revoked access 403s (and the API writes a `denied` row — the access
    log is INSERT-only, so the row itself is not readable from here);
  - a client with live access cannot be invited again;
  - a section the firm switches off is gone from the portal questionnaire
    and still on /v1/firm/questionnaire (PR 3's done-when) — and the firm's
    config is put back as it was found before the test returns.

WHO the client is comes from `seeds/<target>.json` — a fixture case's
`clients` — exactly as the staff people do. A fixture with no client skips
these tests and says so, rather than inventing one.

Scratch discipline: the revoke test re-invites the same client before it
returns, which reuses the SAME login (the revoked row's subject), so the
seeded client is left as the seed left it.
"""

from __future__ import annotations

from typing import Any

import pytest

from tests.integration.cognito_srp import SignInError, sign_in
from tests.integration.conftest import Api, _required


def _seeded_client(fixture: dict[str, Any]) -> dict[str, Any] | None:
    found: dict[str, Any] | None = None
    for entry in fixture.get("cases") or []:
        for client in entry.get("clients") or []:
            if not (client.get("handle") and client.get("email")):
                continue
            if found is None:
                found = {**client, "firmName": entry.get("firm"), "cases": 0}
            if client["handle"] == found["handle"] and not client.get("hidden"):
                found["cases"] += 1
    return found


@pytest.fixture(scope="module")
def seeded_client(fixture: dict[str, Any]) -> dict[str, Any]:
    found = _seeded_client(fixture)
    if found is None:
        pytest.skip("the seed fixture gives no client portal access")
    return found


@pytest.fixture(scope="module")
def portal_token(seeded_client: dict[str, Any]) -> str:
    """The seeded client, signed in over SRP through the PORTAL's app client
    — the same pool the staff tokens come from, a different client id."""
    try:
        result = sign_in(
            pool_id=_required("INTEGRATION_AUTH_POOL_ID"),
            client_id=_required("INTEGRATION_AUTH_PORTAL_CLIENT_ID"),
            email=str(seeded_client["email"]),
            password=_required("E2E_TEST_USER_PASSWORD"),
        )
    except SignInError as refusal:
        pytest.fail(f"could not sign the seeded client in: {refusal}")
    return str(result["AccessToken"])


@pytest.fixture(scope="module")
def as_client(base_url: str, portal_token: str) -> Api:
    return Api(base_url, portal_token)


@pytest.fixture(scope="module")
def case_id(as_client: Api) -> str:
    """A case the client sees — the first /v1/portal/cases lists."""
    cases = as_client.get("/v1/portal/cases")["cases"]
    if not cases:
        pytest.fail("the seeded client lists no case")
    return str(cases[0]["id"])


def _portal_rows(admin: Api, subject: str) -> list[tuple[str, dict[str, Any]]]:
    """(case id, portal panel row) for every case where `subject` is the
    client's login — the staff side of the same fact."""
    rows: list[tuple[str, dict[str, Any]]] = []
    cursor: str | None = None
    while True:
        params: dict[str, str] = {"limit": "50"}
        if cursor:
            params["cursor"] = cursor
        page = admin.get("/v1/cases", **params)
        for case in page.get("cases") or []:
            panel = admin.get(f"/v1/cases/{case['id']}/portal/clients")["clients"]
            rows += [
                (str(case["id"]), row)
                for row in panel
                if (row.get("portal") or {}).get("subject") == subject
            ]
        cursor = page.get("nextCursor")
        if not cursor:
            return rows


def test_the_seeded_client_reaches_the_portal(
    as_client: Api, seeded_client: dict[str, Any]
):
    me = as_client.get("/v1/portal/me")

    assert me["displayName"]
    assert me["firm"] == {"name": seeded_client["firmName"]}
    assert "caseId" not in me


def test_the_client_lists_every_case_but_the_hidden_one(
    admin: Api, as_client: Api, seeded_client: dict[str, Any]
):
    cases = as_client.get("/v1/portal/cases")["cases"]
    subject = as_client.get("/v1/portal/me")["subject"]

    assert len(cases) == seeded_client["cases"]
    for case in cases:
        # The public status: chapter and stage, nothing else of the case
        # record (ADR 0023 decision 4).
        assert set(case) == {"id", "roles", "status"}
        assert set(case["status"]) == {"chapter", "stage"}
        assert as_client.get(f"/v1/portal/cases/{case['id']}")["id"] == case["id"]
    listed = {case["id"] for case in cases}
    rows = _portal_rows(admin, subject)
    hidden = [case_id for case_id, row in rows if row["hidden"]]
    for case_id in hidden:
        assert case_id not in listed
        as_client.get(f"/v1/portal/cases/{case_id}", expect=404)
        as_client.get(f"/v1/portal/cases/{case_id}/questionnaire", expect=404)
    shared = {case_id for case_id, row in rows if row["sharedLogin"]}
    for case in cases:
        if case["id"] in shared:
            assert sorted(case["roles"]) == ["debtor_1", "debtor_2"]


def test_a_portal_token_is_refused_by_staff_routes(as_client: Api):
    as_client.get("/v1/me", expect=401)
    as_client.get("/v1/cases", expect=401)


def test_a_staff_token_is_refused_by_the_portal(admin: Api):
    admin.get("/v1/portal/me", expect=401)
    admin.get("/v1/portal/cases", expect=401)


def _client_id(admin: Api, as_client: Api, case_id: str) -> str:
    subject = as_client.get("/v1/portal/me")["subject"]
    panel = admin.get(f"/v1/cases/{case_id}/portal/clients")["clients"]
    [row] = [r for r in panel if (r.get("portal") or {}).get("subject") == subject]
    return str(row["clientId"])


def test_a_client_with_live_access_cannot_be_invited_again(
    admin: Api, as_client: Api, case_id: str
):
    client_id = _client_id(admin, as_client, case_id)
    admin.post(f"/v1/firm/clients/{client_id}/portal/invitation", expect=409)


def test_a_revoked_client_is_refused_until_re_invited(
    admin: Api, as_client: Api, seeded_client: dict[str, Any], case_id: str
):
    client_id = _client_id(admin, as_client, case_id)
    subject = as_client.get("/v1/portal/me")["subject"]
    record = admin.get(f"/v1/firm/clients/{client_id}")

    admin.post(f"/v1/firm/clients/{client_id}/portal/revoke", expect=200)
    try:
        # The same, still-unexpired access token: revocation is a store read
        # on every request, not a token lifetime.
        as_client.get("/v1/portal/me", expect=403)
    finally:
        # The invitation reads the record's address; the seed's login may be
        # a different one, so point the record at it for the re-invite.
        admin.put(
            f"/v1/firm/clients/{client_id}",
            {**record, "email": seeded_client["email"]},
        )
        try:
            again = admin.post(
                f"/v1/firm/clients/{client_id}/portal/invitation", expect=201
            )
        finally:
            admin.put(f"/v1/firm/clients/{client_id}", record)
        assert again["portal"]["subject"] == subject

    as_client.get("/v1/portal/me")


# ── The questionnaire (ADR 0023 PR 3 / #362) ────────────────────


def _save_body(sections: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "sections": [
            {
                "id": section["id"],
                "enabled": section["enabled"],
                "instructions": section["instructions"],
            }
            for section in sections
        ]
    }


def test_a_section_switched_off_is_hidden_from_the_client_and_kept_for_staff(
    admin: Api, as_client: Api, case_id: str
):
    """The ADR's done-when for PR 3, against the deployed stack.

    It changes the FIRM's config — there is no scratch firm — so it puts the
    config back exactly as it found it before it returns: a firm that was on
    the defaults is reset (the item deleted), one that had saved is saved
    again with what it had."""
    before = admin.get("/v1/firm/questionnaire")
    target = next(
        (s["id"] for s in before["sections"] if s["switchable"] and s["enabled"]),
        None,
    )
    if target is None:
        pytest.skip("the firm already hides every switchable section")
    switched = [
        {**s, "enabled": False} if s["id"] == target else s for s in before["sections"]
    ]

    admin.put("/v1/firm/questionnaire", _save_body(switched))
    try:
        seen_by_client = [
            s["id"]
            for s in as_client.get(f"/v1/portal/cases/{case_id}/questionnaire")[
                "sections"
            ]
        ]
        staff_view = admin.get("/v1/firm/questionnaire")["sections"]
    finally:
        if before["isDefault"]:
            admin.delete("/v1/firm/questionnaire", expect=200)
        else:
            admin.put("/v1/firm/questionnaire", _save_body(before["sections"]))

    assert target not in seen_by_client
    assert "personal_information" in seen_by_client
    assert [s["id"] for s in staff_view] == [s["id"] for s in before["sections"]]
    assert {s["id"]: s["enabled"] for s in staff_view}[target] is False
    after = admin.get("/v1/firm/questionnaire")
    assert after["isDefault"] == before["isDefault"]
    assert after["sections"] == before["sections"]


def test_the_questionnaire_routes_keep_the_two_principals_apart(
    admin: Api, as_client: Api
):
    as_client.get("/v1/firm/questionnaire", expect=401)
    admin.get("/v1/portal/cases/any/questionnaire", expect=401)


# ── The answers (ADR 0023 PR 4 / #363) ──────────────────────────
#
# The seeded client's cases are FIXTURE cases — the only cases a client
# exists for — so this writes nothing the suite cannot take back: it answers
# a RECORD question (a new row, not a change to the fixture's debtor),
# accepts it as the firm's admin, and deletes the record it made before it
# returns. The candidate rows themselves stay, `accepted` and `withdrawn`:
# the queue is retained by design (case-data-model.md — corrections,
# rejections and withdrawals are the quality signal), and has no delete.

# Record questions, in preference order, with an answer that describes
# nobody, and the collection each one's record lands in.
_RECORD_ANSWERS = (
    ("other.lease", "contract_leases", {"counterparty_name": "Integration Lessor"}),
    ("debts.creditor", "creditors", {"name": "Integration Creditor"}),
    ("property.bank_account", "assets", {"description": "Integration Bank, checking"}),
)


def _a_role(as_client: Api, case_id: str) -> str:
    """A debtor role the client holds on the case. A client who is both
    debtors must name one (ADR 0023 § Binding), so the test always does."""
    [case] = [
        c for c in as_client.get("/v1/portal/cases")["cases"] if c["id"] == case_id
    ]
    return str(case["roles"][0])


def _answerable(as_client: Api, case_id: str) -> tuple[str, str, dict[str, Any]]:
    asked = {
        question["id"]
        for section in as_client.get(f"/v1/portal/cases/{case_id}/questionnaire")[
            "sections"
        ]
        for question in section["questions"]
    }
    for question_id, collection, value in _RECORD_ANSWERS:
        if question_id in asked:
            return question_id, collection, value
    pytest.skip("the firm shows none of the record questions this test answers")


def test_an_answer_reaches_the_case_only_through_the_review_queue(
    admin: Api, as_client: Api, case_id: str
):
    """The ADR's done-when for PR 4: the client answers; the answer is a
    pending candidate and nothing in the case; staff accept it through the
    queue; the record carries `client_answered` provenance."""
    question_id, collection, value = _answerable(as_client, case_id)
    listing = f"/v1/cases/{case_id}/{collection}"
    before = {r["id"] for r in admin.get(listing)[collection]}

    answer = as_client.post(
        f"/v1/portal/cases/{case_id}/answers",
        {
            "questionId": question_id,
            "value": value,
            "filingRole": _a_role(as_client, case_id),
        },
    )
    record_id: str | None = None
    try:
        assert answer["status"] == "pending"
        # Nothing reached the case.
        assert {r["id"] for r in admin.get(listing)[collection]} == before
        # Staff see it, from the client, with its question.
        queue = admin.get(
            f"/v1/cases/{case_id}/extraction/candidates", status="pending"
        )["candidates"]
        [row] = [c for c in queue if c["id"] == answer["id"]]
        assert row["origin"]["channel"] == "client"
        assert row["question"]["id"] == question_id
        assert (
            row["client"]["displayName"]
            == as_client.get("/v1/portal/me")["displayName"]
        )

        reviewed = admin.post(
            f"/v1/cases/{case_id}/extraction/candidates/{answer['id']}/review",
            {"action": "accept"},
            expect=200,
        )
        record = reviewed["record"]
        record_id = str(record["id"])
        entries = list(record["provenance"].values())
        assert {entry["source"] for entry in entries} == {"client_answered"}
        assert all(entry["extraction_id"] == answer["id"] for entry in entries)
        assert all(entry["confirmed_by"] and entry["confirmed_at"] for entry in entries)
        # The client sees where it stands, and can no longer change it.
        mine = {
            a["id"]: a["status"]
            for a in as_client.get(f"/v1/portal/cases/{case_id}/answers")["answers"]
        }
        assert mine[answer["id"]] == "accepted"
        as_client.put(
            f"/v1/portal/cases/{case_id}/answers/{answer['id']}",
            {"value": value},
            expect=409,
        )
    finally:
        if record_id is not None:
            admin.delete(f"{listing}/{record_id}", expect=(200, 204))
        else:
            as_client.delete(
                f"/v1/portal/cases/{case_id}/answers/{answer['id']}", expect=(200, 409)
            )


def test_a_pending_answer_can_be_changed_and_withdrawn(as_client: Api, case_id: str):
    question_id, _, value = _answerable(as_client, case_id)
    key = next(iter(value))
    answer = as_client.post(
        f"/v1/portal/cases/{case_id}/answers",
        {
            "questionId": question_id,
            "value": value,
            "filingRole": _a_role(as_client, case_id),
        },
    )

    changed = as_client.put(
        f"/v1/portal/cases/{case_id}/answers/{answer['id']}",
        {"value": {key: "Changed answer"}},
    )
    withdrawn = as_client.delete(
        f"/v1/portal/cases/{case_id}/answers/{answer['id']}", expect=200
    )

    assert changed["status"] == "pending"
    assert changed["value"][key] == "Changed answer"
    assert withdrawn["status"] == "withdrawn"


def test_the_answer_routes_keep_the_two_principals_apart(admin: Api, case_id: str):
    admin.get(f"/v1/portal/cases/{case_id}/answers", expect=401)
    admin.post(
        f"/v1/portal/cases/{case_id}/answers",
        {"questionId": "other.lease", "value": {"counterparty_name": "X"}},
        expect=401,
    )
