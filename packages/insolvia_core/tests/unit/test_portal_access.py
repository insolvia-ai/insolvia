"""Portal access keyed to the client record (#501): who may be invited,
which login an existing account reuses, the per-case rule, and the item
shape both stores write.

Every identifier below is obviously fake. This repo is public.
"""

from __future__ import annotations

from dataclasses import replace

import pytest
from insolvia_core.access_log import ACTIONS, access_item, record_access
from insolvia_core.auth import (
    AuthenticationError,
    AuthFailureReason,
    portal_settings_or_raise,
)
from insolvia_core.candidates import ORIGIN_CHANNELS
from insolvia_core.debtors import Debtor
from insolvia_core.errors import ConflictError, ValidationError
from insolvia_core.fields import PersonName
from insolvia_core.firm_clients import FirmClient
from insolvia_core.firms import (
    CLIENT_PORTAL,
    FEATURES,
    HIDDEN,
    ROLES,
    default_permissions,
)
from insolvia_core.portal_access import (
    ACTIVE,
    INVITED,
    REVOKED,
    PortalAccess,
    PortalCaseFacts,
    access_from_item,
    activate,
    case_roles,
    client_display_name,
    create_access,
    invitation_email,
    login_for_existing_account,
    refuse_reinvite,
    resent,
    revoke,
    shared_login_refusal,
)
from insolvia_core.portal_access import (
    access_item as portal_item,
)

FIRM = "00000000-0000-4000-8000-00000000f18a"
CASE = "00000000-0000-4000-8000-0000000ca5e1"
STAFF = "00000000-0000-4000-8000-00000000a11c"
PAT = "00000000-0000-4000-8000-0000000000a1"
SAM = "00000000-0000-4000-8000-0000000000a2"
CLIENT = "client-pat"
OTHER_CLIENT = "client-sam"
NOW = "2026-12-14T00:00:00Z"


def access(
    client_id: str = CLIENT, subject: str = PAT, status: str = INVITED
) -> PortalAccess:
    return replace(
        create_access(
            firm_id=FIRM,
            client_id=client_id,
            subject=subject,
            email=f"{client_id}@Example.test",
            invited_by=STAFF,
        ),
        status=status,
    )


def firm_client(**changes: object) -> FirmClient:
    base = FirmClient(
        id=CLIENT,
        firm_id=FIRM,
        status="active",
        created_at=NOW,
        updated_at=NOW,
        created_by=STAFF,
        name=PersonName(given="Pat", middle="Q", surname="Example", suffix="Jr."),
        email=" Pat@Example.test ",
    )
    return replace(base, **changes)  # type: ignore[arg-type]


def debtor(role: str, client_id: str | None) -> Debtor:
    return Debtor(
        id=f"d-{role}",
        case_id=CASE,
        filing_role=role,
        created_at=NOW,
        updated_at=NOW,
        client_id=client_id,
    )


# ── Invitation ──────────────────────────────────────────────────


def test_an_invitation_goes_to_the_client_records_address_lowercased():
    assert invitation_email(firm_client(), has_case=True) == "pat@example.test"


@pytest.mark.parametrize(
    ("changes", "has_case"),
    [({"email": None}, True), ({"email": " "}, True), ({}, False)],
)
def test_a_client_with_no_email_or_no_case_is_a_400(changes, has_case):
    with pytest.raises(ValidationError):
        invitation_email(firm_client(**changes), has_case=has_case)


@pytest.mark.parametrize("changes", [{"status": "archived"}, {"merged_into": "x"}])
def test_an_archived_or_merged_client_is_a_409(changes):
    with pytest.raises(ConflictError):
        invitation_email(firm_client(**changes), has_case=True)


def test_live_access_is_resent_never_reinvited():
    refuse_reinvite(None)
    refuse_reinvite(access(status=REVOKED))
    for status in (INVITED, ACTIVE):
        with pytest.raises(ConflictError):
            refuse_reinvite(access(status=status))


def test_an_existing_account_reuses_this_clients_own_login():
    known = [access(status=REVOKED)]
    assert login_for_existing_account(CLIENT, known) == PAT


def test_an_existing_account_live_for_another_client_is_a_409():
    with pytest.raises(ConflictError):
        login_for_existing_account(CLIENT, [access(OTHER_CLIENT, SAM, ACTIVE)])


def test_a_revoked_login_of_another_client_may_be_reused():
    assert (
        login_for_existing_account(CLIENT, [access(OTHER_CLIENT, SAM, REVOKED)]) == SAM
    )


def test_an_account_this_firm_does_not_know_is_a_409():
    # A colleague's staff account, or another firm's client (until #491).
    with pytest.raises(ConflictError):
        login_for_existing_account(CLIENT, [])


def test_transitions():
    assert activate(access()).status == ACTIVE
    assert activate(access(status=REVOKED)).status == REVOKED
    assert revoke(access()).status == REVOKED
    with pytest.raises(ConflictError):
        revoke(access(status=REVOKED))
    with pytest.raises(ConflictError):
        resent(access(status=ACTIVE))
    assert resent(access()).status == INVITED


# ── The per-case rule ───────────────────────────────────────────


def test_a_client_answers_for_their_own_debtors_role():
    debtors = [debtor("debtor_1", OTHER_CLIENT), debtor("debtor_2", CLIENT)]
    assert case_roles(CLIENT, debtors, None) == ("debtor_2",)


def test_a_case_with_no_debtor_of_theirs_is_not_reachable():
    assert case_roles(CLIENT, [debtor("debtor_1", OTHER_CLIENT)], None) == ()


def test_a_non_filing_spouse_has_no_login():
    assert case_roles(CLIENT, [debtor("non_filing_spouse", CLIENT)], None) == ()


def test_a_hidden_case_is_not_reachable():
    facts = PortalCaseFacts(CASE, CLIENT, hidden=True)
    assert case_roles(CLIENT, [debtor("debtor_1", CLIENT)], facts) == ()


def test_a_shared_login_answers_for_both_roles():
    debtors = [debtor("debtor_1", CLIENT), debtor("debtor_2", OTHER_CLIENT)]
    facts = PortalCaseFacts(CASE, CLIENT, shared_login=True)
    assert case_roles(CLIENT, debtors, facts) == ("debtor_1", "debtor_2")


def test_a_share_needs_live_access_and_a_joint_case_whose_other_client_has_none():
    joint = [debtor("debtor_1", CLIENT), debtor("debtor_2", OTHER_CLIENT)]
    live = {CLIENT: access(), OTHER_CLIENT: None}
    assert shared_login_refusal(CLIENT, joint, live) is None
    assert shared_login_refusal(OTHER_CLIENT, joint, live) is not None
    assert shared_login_refusal(CLIENT, joint[:1], live) is not None
    assert shared_login_refusal("stranger", joint, live) is not None
    both = {CLIENT: access(), OTHER_CLIENT: access(OTHER_CLIENT, SAM)}
    assert shared_login_refusal(CLIENT, joint, both) is not None
    revoked = {CLIENT: access(), OTHER_CLIENT: access(OTHER_CLIENT, SAM, REVOKED)}
    assert shared_login_refusal(CLIENT, joint, revoked) is None


# ── Shapes ──────────────────────────────────────────────────────


def test_an_item_round_trips_and_names_no_roles_or_display_name():
    row = access()
    item = portal_item(row)
    assert access_from_item(item) == row
    assert "roles" not in item
    assert "displayName" not in item
    assert row.email == "client-pat@example.test"


def test_a_row_this_module_did_not_write_raises():
    with pytest.raises(ValidationError):
        access_from_item({**portal_item(access()), "status": "pending"})
    with pytest.raises(ValidationError):
        access_from_item({"status": "active"})


def test_the_display_name_is_the_client_records():
    assert client_display_name(firm_client()) == "Pat Q Example Jr."


# ── The neighbours ADR 0023 touches ─────────────────────────────


@pytest.mark.parametrize("role", ROLES)
def test_client_portal_is_a_feature_hidden_from_every_role_by_default(role):
    assert CLIENT_PORTAL in FEATURES
    assert default_permissions(role)[CLIENT_PORTAL] == HIDDEN


def test_client_is_an_origin_channel():
    assert "client" in ORIGIN_CHANNELS


def test_a_share_row_records_its_roles_and_its_client():
    share = access_item(
        record_access(
            case_id=CASE,
            principal=STAFF,
            action="portal.share",
            roles=("debtor_1", "debtor_2"),
            about_client_id=CLIENT,
        )
    )
    read = access_item(record_access(case_id=CASE, principal=PAT, action="portal.read"))

    assert (share["roles"], share["clientId"], share["caseId"]) == (
        "debtor_1,debtor_2",
        CLIENT,
        CASE,
    )
    assert "roles" not in read


def test_an_invitation_row_is_keyed_by_the_client():
    item = access_item(
        record_access(client_id=CLIENT, principal=STAFF, action="portal.invite")
    )

    assert item["PK"] == f"CLIENT#{CLIENT}"
    assert "caseId" not in item


def test_about_client_belongs_on_a_case_row_only():
    with pytest.raises(ValueError, match="case-keyed"):
        record_access(
            client_id=CLIENT,
            principal=STAFF,
            action="portal.hide",
            about_client_id=CLIENT,
        )


def test_the_old_client_invite_verbs_are_retired():
    assert "client.invite" not in ACTIONS
    assert "client.revoke" not in ACTIONS


# ── The portal verify profile ───────────────────────────────────


@pytest.mark.parametrize(
    ("portal", "staff"),
    [(None, "staff-client"), ("portal-client", None), ("same", "same")],
)
def test_the_portal_profile_refuses_to_exist_unless_disjoint_from_staff(portal, staff):
    with pytest.raises(AuthenticationError) as refused:
        portal_settings_or_raise(
            "https://issuer.example.test", portal, staff_client_id=staff
        )

    assert refused.value.reason is AuthFailureReason.NOT_CONFIGURED


def test_the_portal_profile_verifies_the_portal_client():
    settings = portal_settings_or_raise(
        "https://issuer.example.test/", "portal-client", staff_client_id="staff-client"
    )

    assert (settings.issuer_url, settings.client_id) == (
        "https://issuer.example.test",
        "portal-client",
    )
