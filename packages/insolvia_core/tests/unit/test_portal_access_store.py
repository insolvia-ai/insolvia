"""Both PortalAccessStore implementations (#501, ADR 0030).

Every test runs against the memory twin and the Postgres adapter, held to the
same rules: one row per client per firm, one live access per login per firm,
resolution that ignores revoked rows, and a refused write that leaves nothing
behind.

Every identifier below is obviously fake. This repo is public.
"""

from __future__ import annotations

from dataclasses import replace

import pytest
from insolvia_core.adapters.memory.portal_access_store import MemoryPortalAccessStore
from insolvia_core.adapters.postgres.portal_access_store import (
    PostgresPortalAccessStore,
)
from insolvia_core.errors import ConflictError
from insolvia_core.portal_access import (
    ACTIVE,
    REVOKED,
    PortalAccess,
    PortalCaseFacts,
    create_access,
)

from tests.unit.backends import seed_cases

FIRM = "00000000-0000-4000-8000-00000000f18a"
OTHER_FIRM = "00000000-0000-4000-8000-00000000f18b"
CASE = "00000000-0000-4000-8000-0000000ca5e1"
OTHER_CASE = "00000000-0000-4000-8000-0000000ca5e2"
STAFF = "00000000-0000-4000-8000-00000000a11c"
PAT = "00000000-0000-4000-8000-0000000000a1"
SAM = "00000000-0000-4000-8000-0000000000a2"
CLIENT = "client-pat"
OTHER_CLIENT = "client-sam"


@pytest.fixture(params=["memory", "postgres"])
def store(request):
    if request.param == "memory":
        return MemoryPortalAccessStore()
    postgres = request.getfixturevalue("postgres")
    for firm_id in (FIRM, OTHER_FIRM):  # `firm_id` is a foreign key
        postgres.execute("INSERT INTO firms (id, item) VALUES (%s, '{}')", (firm_id,))
    url = request.getfixturevalue("postgres_url")
    seed_cases(url, CASE, OTHER_CASE, firm_id=FIRM)
    return PostgresPortalAccessStore(url)


def access(
    client_id: str = CLIENT, subject: str = PAT, firm_id: str = FIRM
) -> PortalAccess:
    return create_access(
        firm_id=firm_id,
        client_id=client_id,
        subject=subject,
        email=f"{subject}@example.test",
        invited_by=STAFF,
    )


def test_an_invitation_is_read_back_by_key_subject_and_email(store):
    row = access()
    store.invite(row)

    assert store.get(FIRM, CLIENT) == row
    assert store.find(PAT) == (row,)
    assert store.find_by_email(FIRM, f"{PAT.upper()}@example.test") == (row,)
    assert store.find_by_email(OTHER_FIRM, f"{PAT}@example.test") == ()


def test_a_live_client_cannot_be_invited_again(store):
    store.invite(access())
    with pytest.raises(ConflictError):
        store.invite(access(subject=SAM))

    assert store.get(FIRM, CLIENT).subject == PAT


def test_a_revoked_client_is_reinvited_into_the_same_row(store):
    store.invite(access())
    store.update(replace(access(), status=REVOKED))

    store.invite(access(subject=SAM))

    assert store.get(FIRM, CLIENT).subject == SAM
    assert store.find(PAT) == ()


def test_one_live_access_per_login_per_firm(store):
    store.invite(access())
    with pytest.raises(ConflictError):
        store.invite(access(OTHER_CLIENT))

    assert store.get(FIRM, OTHER_CLIENT) is None


def test_a_revoked_login_may_serve_another_client(store):
    store.invite(access())
    store.update(replace(access(), status=REVOKED))

    store.invite(access(OTHER_CLIENT))

    assert [row.client_id for row in store.find(PAT)] == [OTHER_CLIENT]


def test_resolution_ignores_revoked_rows_and_does_not_raise_on_two(store):
    store.invite(access())
    store.invite(access(firm_id=OTHER_FIRM))
    assert len(store.find(PAT)) == 2  # the route refuses two; the store reports

    store.update(replace(access(), status=REVOKED))

    assert [row.firm_id for row in store.find(PAT)] == [OTHER_FIRM]


def test_update_rewrites_only_an_existing_row(store):
    assert store.update(access()) is None
    store.invite(access())
    active = replace(access(), status=ACTIVE)

    assert store.update(active) == active
    assert store.get(FIRM, CLIENT) == active


def test_the_case_facts(store):
    assert store.case_facts(CASE) == ()
    store.set_hidden(CASE, CLIENT, hidden=True)
    store.set_shared_login(CASE, CLIENT)

    assert store.case_facts(CASE) == (
        PortalCaseFacts(CASE, CLIENT, hidden=True, shared_login=True),
    )

    store.set_hidden(CASE, CLIENT, hidden=False)
    store.set_shared_login(CASE, None)
    assert store.case_facts(CASE) == (PortalCaseFacts(CASE, CLIENT),)


def test_one_shared_login_per_case(store):
    store.set_shared_login(CASE, CLIENT)
    store.set_shared_login(CASE, OTHER_CLIENT)

    shared = [f.client_id for f in store.case_facts(CASE) if f.shared_login]
    assert shared == [OTHER_CLIENT]


def test_inviting_the_other_client_ends_the_shares_answering_for_them(store):
    store.invite(access())
    store.set_shared_login(CASE, CLIENT)
    store.set_shared_login(OTHER_CASE, CLIENT)

    ended = store.invite(access(OTHER_CLIENT, SAM), end_shares_on=(CASE,))

    assert ended == ((CASE, CLIENT),)
    assert not any(f.shared_login for f in store.case_facts(CASE))
    assert store.case_facts(OTHER_CASE)[0].shared_login


def test_a_refused_invitation_ends_no_share(store):
    store.invite(access())
    store.set_shared_login(CASE, CLIENT)
    with pytest.raises(ConflictError):
        store.invite(access(OTHER_CLIENT), end_shares_on=(CASE,))  # PAT is live

    assert store.case_facts(CASE)[0].shared_login


def test_a_merge_moves_the_access_and_the_facts(store):
    store.invite(access(OTHER_CLIENT))
    store.set_hidden(CASE, OTHER_CLIENT, hidden=True)

    store.move(FIRM, OTHER_CLIENT, CLIENT)

    assert store.get(FIRM, OTHER_CLIENT) is None
    assert store.get(FIRM, CLIENT).subject == PAT
    assert store.case_facts(CASE) == (PortalCaseFacts(CASE, CLIENT, hidden=True),)


def test_a_merge_keeps_the_survivors_live_access_over_a_revoked_one(store):
    store.invite(access())
    store.invite(access(OTHER_CLIENT, SAM))
    store.update(replace(access(OTHER_CLIENT, SAM), status=REVOKED))

    store.move(FIRM, OTHER_CLIENT, CLIENT)

    assert store.get(FIRM, CLIENT).subject == PAT
    assert store.get(FIRM, OTHER_CLIENT) is None


def test_a_merge_of_two_live_logins_is_refused(store):
    store.invite(access())
    store.invite(access(OTHER_CLIENT, SAM))
    store.set_hidden(CASE, OTHER_CLIENT, hidden=True)

    with pytest.raises(ConflictError):
        store.move(FIRM, OTHER_CLIENT, CLIENT)

    assert store.get(FIRM, OTHER_CLIENT).subject == SAM
    assert store.case_facts(CASE)[0].client_id == OTHER_CLIENT
