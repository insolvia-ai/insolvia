"""The client principal (ADR 0023), with portal access keyed to the client
record (#501; the spec is #489's resolution): resolution, the per-request
case check, the firm's invite / resend / revoke, the per-case hidden and
shared-login facts, archive and merge — and the disjointness that keeps the
two principal classes apart.

Walked over the WHOLE URL map rather than a hand-picked list: every
/v1/portal/ route admits the client class alone, no other route admits it at
all, and every /v1/portal/cases/<case_id>/ route goes through the case check
— so a route added next month is covered without anyone remembering.

Tokens are signed for real, as everywhere else. Every identifier below is
obviously fake. This repo is public.
"""

from __future__ import annotations

import inspect
import re
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from insolvia_api.adapters.memory.mailer_client import InMemoryMailerClient
from insolvia_api.adapters.memory.waitlist_store import MemoryWaitlistStore
from insolvia_api.api import client_auth
from insolvia_api.api.app_factory import (
    api_routes,
    create_app,
    dependency_calls,
    principal_classes,
)
from insolvia_api.api.auth import CLIENT, STAFF
from insolvia_api.api.client_auth import portal_case
from insolvia_api.api.dependencies import ApiDependencies
from insolvia_api.api.routes import portal as portal_routes
from insolvia_api.core.config import load_config
from insolvia_core.adapters.memory.access_log import MemoryAccessLog
from insolvia_core.adapters.memory.case_store import MemoryCaseStore
from insolvia_core.adapters.memory.debtor_store import MemoryDebtorStore
from insolvia_core.adapters.memory.firm_store import MemoryFirmStore
from insolvia_core.adapters.memory.jwks_provider import StaticJwksProvider
from insolvia_core.adapters.memory.portal_access_store import (
    MemoryPortalAccessStore,
)
from insolvia_core.adapters.memory.tax_id_cipher import LocalTaxIdCipher
from insolvia_core.adapters.memory.tax_id_store import MemoryTaxIdStore
from insolvia_core.adapters.memory.user_directory import MemoryUserDirectory
from insolvia_core.firms import (
    ADD_EDIT,
    CLIENT_PORTAL,
    CLIENTS,
    HIDDEN,
    VIEW_ONLY,
    Firm,
    FirmUser,
    default_permissions,
)
from insolvia_core.portal_access import create_access

from tests.unit.opening import add_client, case_client_id, portal_invite

ISSUER = "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_EXAMPLE00"
STAFF_CLIENT_ID = "exampleappclientid000000"
PORTAL_CLIENT_ID = "exampleportalclientid000"
KID = "test-key-1"

FIRM_A = "00000000-0000-4000-8000-00000000f18a"
FIRM_B = "00000000-0000-4000-8000-00000000f18b"
ALICE = "00000000-0000-4000-8000-00000000a11c"  # firm A admin
BOB = "00000000-0000-4000-8000-00000000b0b0"  # firm A paralegal, no client_portal
DANA = "00000000-0000-4000-8000-00000000da4a"  # firm A paralegal, granted it
ERIN = "00000000-0000-4000-8000-00000000e414"  # client_portal, but clients hidden
CAROL = "00000000-0000-4000-8000-0000000ca201"  # firm B admin

_PRIVATE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def token(subject: str, client_id: str) -> dict[str, str]:
    now = int(time.time())
    encoded = jwt.encode(
        {
            "iss": ISSUER,
            "client_id": client_id,
            "token_use": "access",
            "sub": subject,
            "username": subject,
            "iat": now,
            "exp": now + 3600,
        },
        _PRIVATE_KEY,  # type: ignore[arg-type]
        algorithm="RS256",
        headers={"kid": KID},
    )
    return {"Authorization": f"Bearer {encoded}"}


def staff(subject: str) -> dict[str, str]:
    return token(subject, STAFF_CLIENT_ID)


def portal(subject: str) -> dict[str, str]:
    return token(subject, PORTAL_CLIENT_ID)


def firm(firm_id: str, name: str, status: str = "active") -> Firm:
    return Firm(
        id=firm_id,
        name=name,
        status=status,
        created_at="2026-01-01T00:00:00.000Z",
        updated_at="2026-01-01T00:00:00.000Z",
    )


def member(
    subject: str,
    firm_id: str = FIRM_A,
    *,
    is_admin: bool = False,
    grants: dict[str, str] | None = None,
) -> FirmUser:
    permissions = {**default_permissions("paralegal"), **(grants or {})}
    return FirmUser(
        firm_id=firm_id,
        subject=subject,
        email=f"{subject[-4:]}@example.test",
        first_name="Person",
        last_name=subject[-4:],
        role="paralegal",
        is_admin=is_admin,
        access_all_cases=True,
        permissions=permissions,
        status="active",
        created_at="2026-01-01T00:00:00.000Z",
        updated_at="2026-01-01T00:00:00.000Z",
    )


@pytest.fixture
def firms():
    store = MemoryFirmStore()
    store.create_firm(firm(FIRM_A, "Example & Partners"))
    store.create_firm(firm(FIRM_B, "Other Firm LLP"))
    store.add_user(member(ALICE, is_admin=True))
    store.add_user(member(BOB))
    store.add_user(member(DANA, grants={CLIENT_PORTAL: ADD_EDIT, CLIENTS: VIEW_ONLY}))
    store.add_user(member(ERIN, grants={CLIENT_PORTAL: ADD_EDIT, CLIENTS: HIDDEN}))
    store.add_user(member(CAROL, FIRM_B, is_admin=True))
    return store


@pytest.fixture
def bindings():
    return MemoryPortalAccessStore()


@pytest.fixture
def directory():
    return MemoryUserDirectory()


@pytest.fixture
def access_log():
    return MemoryAccessLog()


@pytest.fixture
def mailer():
    return InMemoryMailerClient()


def build(
    firms,
    bindings,
    directory,
    access_log,
    mailer,
    **config: str,
):
    debtors = MemoryDebtorStore()
    app = create_app(
        ApiDependencies(
            config=load_config(
                {
                    "INSOLVIA_ENV": "local",
                    "AUTH_ISSUER_URL": ISSUER,
                    "AUTH_CLIENT_ID": STAFF_CLIENT_ID,
                    "AUTH_PORTAL_CLIENT_ID": PORTAL_CLIENT_ID,
                    **config,
                }
            ),
            waitlist_store=MemoryWaitlistStore(),
            mailer=mailer,
            jwks_provider=StaticJwksProvider({KID: _PRIVATE_KEY.public_key()}),
            case_store=MemoryCaseStore(debtor_store=debtors),
            debtor_store=debtors,
            # The staff debtor read (finding a case's client) requires them.
            tax_id_store=MemoryTaxIdStore(),
            tax_id_cipher=LocalTaxIdCipher(),
            access_log=access_log,
            firm_store=firms,
            user_directory=directory,
            portal_access_store=bindings,
        )
    )
    return app


@pytest.fixture
def app(firms, bindings, directory, access_log, mailer):
    return build(firms, bindings, directory, access_log, mailer)


@pytest.fixture
def client(app):
    return TestClient(app)


def open_case(client, subject: str = ALICE, client_ids: list[str] | None = None) -> str:
    response = client.post(
        "/v1/cases",
        json={
            "chapter": 7,
            "court": "flmb",
            "division": "tampa",
            "client_ids": client_ids or [add_client(client, staff(subject))],
        },
        headers=staff(subject),
    )
    assert response.status_code == 201, response.json()
    return str(response.json()["id"])


def invited_subject(
    client, case_id: str, email: str = "pat@example.test", role: str = "debtor_1"
) -> str:
    return portal_invite(client, staff(ALICE), case_id, email=email, role=role)


def client_of(client, case_id: str, role: str = "debtor_1") -> str:
    return case_client_id(client, staff(ALICE), case_id, role)


def firm_portal(client, client_id: str, verb: str, caller: str = ALICE):
    return client.post(
        f"/v1/firm/clients/{client_id}/portal/{verb}", headers=staff(caller)
    )


def cases_of(client, subject: str) -> list[dict[str, object]]:
    response = client.get("/v1/portal/cases", headers=portal(subject))
    assert response.status_code == 200, response.json()
    return response.json()["cases"]


def hide(client, case_id: str, client_id: str, hidden: bool = True):
    return client.put(
        f"/v1/cases/{case_id}/portal/clients/{client_id}",
        json={"hidden": hidden},
        headers=staff(ALICE),
    )


def share(client, case_id: str, client_id: str):
    return client.put(
        f"/v1/cases/{case_id}/portal/shared-login",
        json={"clientId": client_id},
        headers=staff(ALICE),
    )


def panel(client, case_id: str) -> list[dict[str, object]]:
    response = client.get(f"/v1/cases/{case_id}/portal/clients", headers=staff(ALICE))
    assert response.status_code == 200, response.json()
    return response.json()["clients"]


def actions(access_log: MemoryAccessLog) -> list[tuple[str, str, str]]:
    return [(e.action, e.outcome, e.principal) for e in access_log.events]


# ── Who the portal says you are ─────────────────────────────────


def test_portal_me_is_the_firms_name_and_the_client_records_name(client):
    pat = invited_subject(client, open_case(client))

    response = client.get("/v1/portal/me", headers=portal(pat))

    assert response.status_code == 200
    assert response.json() == {
        "subject": pat,
        "displayName": "Jordan Example",
        "firm": {"name": "Example & Partners"},
    }


def test_a_portal_token_is_refused_by_the_staff_me_route(client):
    pat = invited_subject(client, open_case(client))

    assert client.get("/v1/me", headers=portal(pat)).status_code == 401


def test_a_staff_token_is_refused_by_the_portal(client):
    assert client.get("/v1/portal/me", headers=staff(ALICE)).status_code == 401


# ── Cases, and the per-request case check ───────────────────────


def test_the_client_lists_every_case_their_record_is_on(client):
    first = open_case(client)
    pat = invited_subject(client, first)
    second = open_case(client, client_ids=[client_of(client, first)])

    listed = cases_of(client, pat)

    assert sorted(c["id"] for c in listed) == sorted([first, second])
    assert all(c["roles"] == ["debtor_1"] for c in listed)
    assert listed[0]["status"] == {"chapter": 7, "stage": "intake"}


def test_the_status_follows_the_case(client):
    case_id = open_case(client)
    pat = invited_subject(client, case_id)
    moved = client.patch(
        f"/v1/cases/{case_id}", json={"status": "ready_to_file"}, headers=staff(ALICE)
    )
    assert moved.status_code == 200, moved.json()

    response = client.get(f"/v1/portal/cases/{case_id}", headers=portal(pat))

    assert response.json() == {
        "id": case_id,
        "roles": ["debtor_1"],
        "status": {"chapter": 7, "stage": "ready_to_file"},
    }


def test_a_hidden_case_is_unlisted_and_a_404_and_showing_it_brings_it_back(
    client, access_log
):
    first = open_case(client)
    pat = invited_subject(client, first)
    pat_client = client_of(client, first)
    hidden = open_case(client, client_ids=[pat_client])

    assert hide(client, hidden, pat_client).status_code == 200

    assert [c["id"] for c in cases_of(client, pat)] == [first]
    response = client.get(
        f"/v1/portal/cases/{hidden}/questionnaire", headers=portal(pat)
    )
    assert response.status_code == 404
    denied = access_log.events[-1]
    assert (denied.case_id, denied.about_client_id, denied.outcome) == (
        hidden,
        pat_client,
        "denied",
    )

    hide(client, hidden, pat_client, hidden=False)
    assert len(cases_of(client, pat)) == 2


def test_another_clients_case_and_another_firms_case_are_404s(client):
    pat = invited_subject(client, open_case(client))
    someone_elses = open_case(client)
    other_firm = open_case(client, CAROL)

    for case_id in (someone_elses, other_firm, "no-such-case"):
        response = client.get(f"/v1/portal/cases/{case_id}", headers=portal(pat))
        assert response.status_code == 404, case_id


def test_portal_requests_are_logged_as_the_client_under_the_case(client, access_log):
    case_id = open_case(client)
    pat = invited_subject(client, case_id)

    client.get(f"/v1/portal/cases/{case_id}/questionnaire", headers=portal(pat))

    row = access_log.events[-1]
    assert (row.case_id, row.principal, row.action, row.about_client_id) == (
        case_id,
        pat,
        "portal.read",
        client_of(client, case_id),
    )


# ── Resolution ──────────────────────────────────────────────────


def test_the_first_portal_request_activates_the_invitation(client):
    case_id = open_case(client)
    pat = invited_subject(client, case_id)

    client.get("/v1/portal/me", headers=portal(pat))

    [row] = panel(client, case_id)
    assert row["portal"]["status"] == "active"


def test_revoked_access_is_refused(client):
    case_id = open_case(client)
    pat = invited_subject(client, case_id)
    assert client.get("/v1/portal/me", headers=portal(pat)).status_code == 200

    assert firm_portal(client, client_of(client, case_id), "revoke").status_code == 200

    assert client.get("/v1/portal/me", headers=portal(pat)).status_code == 403
    assert client.get("/v1/portal/cases", headers=portal(pat)).status_code == 403


def test_a_pool_user_with_no_access_is_refused_with_nothing_to_log(
    client, access_log, directory
):
    stranger = directory.create_user("stranger@example.test")

    response = client.get("/v1/portal/me", headers=portal(stranger))

    assert response.status_code == 403
    assert access_log.events == []


def test_a_suspended_firms_clients_are_suspended_with_it(client, firms, access_log):
    case_id = open_case(client)
    pat = invited_subject(client, case_id)
    pat_client = client_of(client, case_id)
    firms.update_firm(firm(FIRM_A, "Example & Partners", status="suspended"))

    response = client.get("/v1/portal/me", headers=portal(pat))

    assert response.status_code == 403
    denied = access_log.events[-1]
    assert (denied.client_id, denied.action, denied.outcome, denied.principal) == (
        pat_client,
        "portal.read",
        "denied",
        pat,
    )


def test_a_login_live_in_two_firms_is_refused_never_guessed(client, bindings):
    pat = invited_subject(client, open_case(client))
    # Cannot happen through the routes until #491; written behind them.
    bindings.invite(
        create_access(
            firm_id=FIRM_B,
            client_id="elsewhere",
            subject=pat,
            email="pat@example.test",
            invited_by=CAROL,
        )
    )

    assert client.get("/v1/portal/me", headers=portal(pat)).status_code == 403


def test_a_client_signed_in_to_the_staff_app_resolves_no_firm(client):
    """A pool account can sign in through ANY app client of the pool. A
    debtor who does so through the web client gets a staff-profile token —
    and their portal access must not read as a firm user."""
    pat = invited_subject(client, open_case(client))

    me = client.get("/v1/me", headers=staff(pat))

    assert me.status_code == 200
    assert "firm" not in me.json()
    assert client.get("/v1/cases", headers=staff(pat)).status_code == 403


@pytest.mark.parametrize(
    "config",
    [
        {"AUTH_PORTAL_CLIENT_ID": ""},
        {"AUTH_PORTAL_CLIENT_ID": STAFF_CLIENT_ID},
    ],
    ids=["unset", "same-as-staff"],
)
def test_the_portal_fails_closed_unless_its_client_is_disjoint(
    firms, bindings, directory, access_log, mailer, config
):
    app = build(firms, bindings, directory, access_log, mailer, **config)
    client = TestClient(app)
    pat = invited_subject(client, open_case(client))

    assert client.get("/v1/portal/me", headers=staff(pat)).status_code == 401
    assert client.get("/v1/portal/me", headers=portal(pat)).status_code == 401


# ── Invite, resend, revoke ──────────────────────────────────────


def test_an_invitation_mints_the_account_and_sends_a_secret_free_context_mail(
    client, directory, mailer, access_log
):
    case_id = open_case(client)

    pat = invited_subject(client, case_id, email="Pat@Example.TEST")

    assert directory.subjects == {"pat@example.test": pat}
    [(email, _)] = mailer.sent
    assert email.to_address == "pat@example.test"
    assert "Example & Partners" in email.text_body
    assert "http://localhost:3000/portal" in email.text_body
    row = access_log.events[-1]
    assert (row.client_id, row.action, row.principal) == (
        client_of(client, case_id),
        "portal.invite",
        ALICE,
    )


def test_a_client_with_no_email_or_no_case_is_a_400(client):
    case_id = open_case(client)
    no_email = firm_portal(client, client_of(client, case_id), "invitation")
    assert no_email.status_code == 400

    prospect = add_client(client, staff(ALICE), email="pros@example.test")
    assert firm_portal(client, prospect, "invitation").status_code == 400


def test_a_client_with_live_access_is_not_invited_twice(client):
    case_id = open_case(client)
    invited_subject(client, case_id)

    again = firm_portal(client, client_of(client, case_id), "invitation")

    assert again.status_code == 409


def test_a_revoked_client_is_reinvited_as_the_same_login(client):
    case_id = open_case(client)
    pat = invited_subject(client, case_id)
    pat_client = client_of(client, case_id)
    firm_portal(client, pat_client, "revoke")

    again = firm_portal(client, pat_client, "invitation")

    assert again.status_code == 201
    assert again.json()["portal"]["subject"] == pat
    assert client.get("/v1/portal/me", headers=portal(pat)).status_code == 200


def test_an_address_live_for_another_client_is_a_409(client):
    invited_subject(client, open_case(client), email="shared@example.test")

    with pytest.raises(AssertionError, match="ConflictError"):
        invited_subject(client, open_case(client), email="shared@example.test")


def test_an_address_this_firm_does_not_know_is_a_409(client, directory):
    directory.create_user("colleague@example.test")  # a staff seat, say

    with pytest.raises(AssertionError, match="ConflictError"):
        invited_subject(client, open_case(client), email="colleague@example.test")


@pytest.mark.parametrize(
    ("caller", "status"), [(BOB, 403), (ERIN, 403), (DANA, 201), (CAROL, 404)]
)
def test_inviting_needs_client_portal_and_clients_and_the_firms_own_client(
    client, caller, status
):
    case_id = open_case(client)
    client_id = client_of(client, case_id)
    record = client.get(f"/v1/firm/clients/{client_id}", headers=staff(ALICE))
    client.put(
        f"/v1/firm/clients/{client_id}",
        json={**record.json(), "email": "pat@example.test"},
        headers=staff(ALICE),
    )

    assert firm_portal(client, client_id, "invitation", caller).status_code == status


def test_an_unused_invitation_is_resent_and_a_used_one_is_not(client, mailer):
    case_id = open_case(client)
    pat = invited_subject(client, case_id)
    pat_client = client_of(client, case_id)

    assert firm_portal(client, pat_client, "resend").status_code == 200
    assert len(mailer.sent) == 2

    client.get("/v1/portal/me", headers=portal(pat))
    assert firm_portal(client, pat_client, "resend").status_code == 409


def test_revoking_is_logged_under_the_client_and_twice_is_a_409(client, access_log):
    case_id = open_case(client)
    invited_subject(client, case_id)
    pat_client = client_of(client, case_id)

    response = firm_portal(client, pat_client, "revoke")

    assert response.json()["portal"]["status"] == "revoked"
    row = access_log.events[-1]
    assert (row.client_id, row.action) == (pat_client, "portal.revoke")
    assert firm_portal(client, pat_client, "revoke").status_code == 409


@pytest.mark.parametrize(
    ("caller", "status"), [(BOB, 403), (ERIN, 403), (DANA, 200), (CAROL, 404)]
)
def test_reading_a_clients_access_needs_client_portal_and_clients(
    client, caller, status
):
    client_id = client_of(client, open_case(client))

    response = client.get(f"/v1/firm/clients/{client_id}/portal", headers=staff(caller))

    assert response.status_code == status


def test_a_clients_access_is_null_until_invited_and_then_its_status(client, access_log):
    case_id = open_case(client)
    pat_client = client_of(client, case_id)
    url = f"/v1/firm/clients/{pat_client}/portal"

    assert client.get(url, headers=staff(ALICE)).json() == {
        "clientId": pat_client,
        "portal": None,
    }
    invited_subject(client, case_id)
    portal_row = client.get(url, headers=staff(ALICE)).json()["portal"]
    assert (portal_row["status"], portal_row["email"]) == (
        "invited",
        "pat@example.test",
    )
    row = access_log.events[-1]
    assert (row.client_id, row.action) == (pat_client, "client.read")


def test_a_client_never_invited_is_a_404_to_revoke(client):
    never = client_of(client, open_case(client))

    assert firm_portal(client, never, "revoke").status_code == 404


# ── Archive and merge ───────────────────────────────────────────


def test_archiving_revokes_and_unarchiving_does_not_restore(client, access_log):
    case_id = open_case(client)
    pat = invited_subject(client, case_id)
    pat_client = client_of(client, case_id)
    status_url = f"/v1/firm/clients/{pat_client}/status"

    archived = client.put(status_url, json={"status": "archived"}, headers=staff(ALICE))

    assert archived.status_code == 200, archived.json()
    assert [e.action for e in access_log.events[-2:]] == [
        "client.update",
        "portal.revoke",
    ]
    assert client.get("/v1/portal/me", headers=portal(pat)).status_code == 403
    client.put(status_url, json={"status": "active"}, headers=staff(ALICE))
    assert client.get("/v1/portal/me", headers=portal(pat)).status_code == 403


def merge(client, survivor: str, merged: str):
    return client.post(
        f"/v1/firm/clients/{survivor}/merge",
        json={"merged_client_id": merged},
        headers=staff(ALICE),
    )


def test_a_merge_moves_the_access_to_the_survivor(client):
    merged_case = open_case(client)
    pat = invited_subject(client, merged_case)
    merged = client_of(client, merged_case)
    survivor_case = open_case(client)
    survivor = client_of(client, survivor_case)

    response = merge(client, survivor, merged)

    assert response.status_code == 200, response.json()
    [row] = panel(client, merged_case)
    assert row["clientId"] == survivor
    assert row["portal"]["subject"] == pat
    listed = sorted(c["id"] for c in cases_of(client, pat))
    assert listed == sorted([merged_case, survivor_case])


def test_a_merge_of_two_live_logins_is_refused(client):
    first = open_case(client)
    second = open_case(client)
    invited_subject(client, first, email="one@example.test")
    invited_subject(client, second, email="two@example.test")

    response = merge(client, client_of(client, first), client_of(client, second))

    assert response.status_code == 409
    assert client_of(client, second) != client_of(client, first)


# ── Hidden, and the shared login on a joint case ────────────────


def joint_case(client) -> tuple[str, str, str]:
    one = add_client(client, staff(ALICE))
    two = add_client(client, staff(ALICE))
    return open_case(client, client_ids=[one, two]), one, two


def test_hiding_needs_a_case_the_caller_sees_and_a_debtor_on_it(client):
    case_id = open_case(client)
    pat_client = client_of(client, case_id)

    assert hide(client, case_id, "someone-else").status_code == 404
    other_firm = open_case(client, CAROL)
    assert hide(client, other_firm, pat_client).status_code == 404
    bad = client.put(
        f"/v1/cases/{case_id}/portal/clients/{pat_client}",
        json={"hidden": "yes"},
        headers=staff(ALICE),
    )
    assert bad.status_code == 400


def test_a_shared_login_answers_for_both_debtors(client, access_log):
    case_id, one, _ = joint_case(client)
    pat = invited_subject(client, case_id)
    assert cases_of(client, pat)[0]["roles"] == ["debtor_1"]

    shared = share(client, case_id, one)

    assert shared.status_code == 200, shared.json()
    assert cases_of(client, pat)[0]["roles"] == ["debtor_1", "debtor_2"]
    row = next(e for e in reversed(access_log.events) if e.action == "portal.share")
    assert (row.case_id, row.about_client_id, row.roles) == (
        case_id,
        one,
        "debtor_1,debtor_2",
    )
    assert [r["sharedLogin"] for r in panel(client, case_id)] == [True, False]


def test_a_share_is_refused_while_the_other_debtor_has_their_own_access(client):
    case_id, one, _ = joint_case(client)
    invited_subject(client, case_id)
    invited_subject(client, case_id, email="sam@example.test", role="debtor_2")

    assert share(client, case_id, one).status_code == 409


def test_inviting_the_other_debtor_ends_the_share(client, access_log):
    case_id, one, _ = joint_case(client)
    pat = invited_subject(client, case_id)
    share(client, case_id, one)

    sam = invited_subject(client, case_id, email="sam@example.test", role="debtor_2")

    assert cases_of(client, pat)[0]["roles"] == ["debtor_1"]
    assert cases_of(client, sam)[0]["roles"] == ["debtor_2"]
    unshare = next(e for e in access_log.events if e.action == "portal.unshare")
    assert (unshare.case_id, unshare.about_client_id) == (case_id, one)


def test_ending_a_share(client):
    case_id, one, _ = joint_case(client)
    pat = invited_subject(client, case_id)
    url = f"/v1/cases/{case_id}/portal/shared-login"
    share(client, case_id, one)

    assert client.delete(url, headers=staff(ALICE)).status_code == 204
    assert cases_of(client, pat)[0]["roles"] == ["debtor_1"]
    assert client.delete(url, headers=staff(ALICE)).status_code == 404


# ── The questionnaire (ADR 0023 PR 3 / #362) ────────────────────

SECTIONS = ["personal_information", "property", "debts", "income", "expenses", "other"]


def questionnaire_save(**overrides: dict[str, object]) -> dict[str, object]:
    return {
        "sections": [
            {"id": section_id, "enabled": True, **overrides.get(section_id, {})}
            for section_id in SECTIONS
        ]
    }


CASE_OF: dict[str, str] = {}


def questionnaire_url(subject: str) -> str:
    return f"/v1/portal/cases/{CASE_OF[subject]}/questionnaire"


def invited_to_new_case(client) -> str:
    case_id = open_case(client)
    subject = invited_subject(client, case_id)
    CASE_OF[subject] = case_id
    return subject


def client_section_ids(client, subject: str) -> list[str]:
    response = client.get(questionnaire_url(subject), headers=portal(subject))
    assert response.status_code == 200, response.json()
    return [section["id"] for section in response.json()["sections"]]


def test_a_client_of_a_firm_that_configured_nothing_sees_every_section(client):
    pat = invited_to_new_case(client)

    response = client.get(questionnaire_url(pat), headers=portal(pat))

    assert response.status_code == 200
    body = response.json()
    assert [s["id"] for s in body["sections"]] == SECTIONS
    # PR 4 adds each section's questions — nothing staff-facing.
    assert set(body["sections"][0]) == {"id", "title", "instructions", "questions"}


def test_a_section_switched_off_is_gone_for_the_client_and_kept_for_staff(client):
    # The ADR's done-when for PR 3, in-process.
    pat = invited_to_new_case(client)
    saved = client.put(
        "/v1/firm/questionnaire",
        json=questionnaire_save(expenses={"enabled": False}),
        headers=staff(ALICE),
    )
    assert saved.status_code == 200, saved.json()

    seen_by_client = client_section_ids(client, pat)
    staff_view = client.get("/v1/firm/questionnaire", headers=staff(ALICE)).json()

    assert "expenses" not in seen_by_client
    assert [s["id"] for s in staff_view["sections"]] == SECTIONS
    assert [s["enabled"] for s in staff_view["sections"]] == [
        True,
        True,
        True,
        True,
        False,
        True,
    ]
    assert staff_view["isDefault"] is False
    assert staff_view["updatedBy"] == ALICE


def test_the_firms_instructions_reach_its_client(client):
    pat = invited_to_new_case(client)
    client.put(
        "/v1/firm/questionnaire",
        json=questionnaire_save(debts={"instructions": "Bring your statements."}),
        headers=staff(ALICE),
    )

    body = client.get(questionnaire_url(pat), headers=portal(pat)).json()

    debts = {k: v for k, v in body["sections"][2].items() if k != "questions"}
    assert debts == {
        "id": "debts",
        "title": "Debts",
        "instructions": "Bring your statements.",
    }


def test_reset_to_defaults_shows_the_client_every_section_again(client):
    pat = invited_to_new_case(client)
    client.put(
        "/v1/firm/questionnaire",
        json=questionnaire_save(other={"enabled": False}),
        headers=staff(ALICE),
    )

    reset = client.delete("/v1/firm/questionnaire", headers=staff(ALICE))

    assert reset.status_code == 200
    assert reset.json()["isDefault"] is True
    assert client_section_ids(client, pat) == SECTIONS


def test_resetting_a_firm_already_on_the_defaults_is_not_an_error(client):
    response = client.delete("/v1/firm/questionnaire", headers=staff(ALICE))

    assert response.status_code == 200
    assert response.json()["isDefault"] is True


def test_another_firms_config_does_not_reach_this_firms_client(client):
    pat = invited_to_new_case(client)

    client.put(
        "/v1/firm/questionnaire",
        json=questionnaire_save(property={"enabled": False}),
        headers=staff(CAROL),
    )

    assert client_section_ids(client, pat) == SECTIONS


def test_personal_information_cannot_be_switched_off_through_the_api(client):
    response = client.put(
        "/v1/firm/questionnaire",
        json=questionnaire_save(personal_information={"enabled": False}),
        headers=staff(ALICE),
    )

    assert response.status_code == 400
    assert response.json()["fields"] == {
        "sections.personal_information.enabled": "Personal information is always on."
    }


@pytest.mark.parametrize(
    ("method", "body"),
    [("get", None), ("put", questionnaire_save()), ("delete", None)],
)
def test_the_questionnaire_config_is_a_firm_administration_setting(
    client, method, body
):
    # BOB is a paralegal on the role defaults: firm_administration hidden.
    response = client.request(
        method, "/v1/firm/questionnaire", json=body, headers=staff(BOB)
    )

    assert response.status_code == 403


def test_reading_the_questionnaire_is_on_the_access_log_as_the_client(
    client, access_log
):
    pat = invited_to_new_case(client)

    client.get(questionnaire_url(pat), headers=portal(pat))

    assert actions(access_log)[-1] == ("portal.read", "allowed", pat)


def test_a_revoked_client_cannot_read_the_questionnaire(client):
    pat = invited_to_new_case(client)
    firm_portal(client, client_of(client, CASE_OF[pat]), "revoke")

    response = client.get(questionnaire_url(pat), headers=portal(pat))

    assert response.status_code == 403


# ── Disjointness, over the whole URL map ────────────────────────

# Routes that authenticate nobody by design — each has its reason in its own
# module docstring. They answer a portal bearer exactly as they answer no
# bearer at all, which is the point: nothing here reads the token.
PUBLIC_RULES = {
    "/health",
    "/v1/waitlist",
    "/v1/unsubscribe",
}

# A path parameter: `{case_id}`.
_PARAMETER = re.compile(r"\{[^{}]+\}")


def _rules(app):
    """(path, method, principal class admitted) for every route, read off its
    dependency tree."""
    for route in api_routes():
        classes = principal_classes(route.dependant)
        admits = CLIENT if CLIENT in classes else (STAFF if classes else None)
        for method in sorted(route.methods or ()):
            yield route.path, method, admits


def test_every_portal_rule_admits_clients_and_no_other_rule_does(app):
    """The static half: which principal class each registered route admits."""
    wrong: list[str] = []
    for path, method, admits in _rules(app):
        is_portal = path.startswith("/v1/portal/")
        if is_portal != (admits == CLIENT):
            wrong.append(f"{method} {path} admits {admits!r}")
    assert not wrong, "\n".join(wrong)
    assert any(path.startswith("/v1/portal/") for path, _, _ in _rules(app))


def test_every_portal_case_route_goes_through_the_case_check(app):
    """#501: a route under /v1/portal/cases/{case_id}/ never holds a case id
    the check has not passed — it takes `PortalCaseDep`."""
    case_routes = [
        route
        for route in api_routes()
        if route.path.startswith("/v1/portal/cases/{case_id}")
    ]
    unchecked = [
        route.path
        for route in case_routes
        if portal_case not in dependency_calls(route.dependant)
    ]
    assert case_routes
    assert not unchecked, unchecked


def test_no_route_outside_the_portal_accepts_a_portal_token(app, client):
    """The behavioural half: a VALID portal token, for a client with live
    access, sent to every route outside /v1/portal/. Each must answer 401 —
    the staff verify profile refusing the client id — except the public
    routes, which read no token at all."""
    case_id = open_case(client)
    pat = invited_subject(client, case_id)
    assert client.get("/v1/portal/me", headers=portal(pat)).status_code == 200

    admitted: list[str] = []
    for rule, method, _ in _rules(app):
        if rule.startswith("/v1/portal/") or rule in PUBLIC_RULES:
            continue
        path = _PARAMETER.sub(case_id, rule)
        response = client.request(method, path, headers=portal(pat), json={})
        if response.status_code != 401:
            admitted.append(f"{method} {rule} -> {response.status_code}")
    assert not admitted, "\n".join(admitted)


def test_no_portal_route_accepts_a_staff_token(app, client):
    refused = [
        rule
        for rule, method, _ in _rules(app)
        if rule.startswith("/v1/portal/")
        and client.request(
            method, _PARAMETER.sub("x", rule), headers=staff(ALICE)
        ).status_code
        != 401
    ]

    assert not refused


def test_the_portal_reads_the_case_only_through_the_projection():
    """ADR 0023 decision 4, pinned at the source: the portal routes and the
    case check never hand a store an `accessor=` (every staff-shaped case
    read takes one — `CaseStore.get`, the listings) and never use the
    worker's accessor-less read. The case reaches a client only as
    `CaseStore.public_status`, inside the check."""
    for module in (portal_routes, client_auth):
        source = inspect.getsource(module)
        assert "accessor=" not in source
        assert "read_for_worker" not in source
    assert ".public_status(" in inspect.getsource(client_auth)
