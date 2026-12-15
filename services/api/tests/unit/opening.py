"""Opening a case in a route test, now that a case is opened FOR A CLIENT
(ADR 0022): `POST /v1/cases` requires `client_ids`, so every suite that opens
one first adds a client to the caller's firm through the real route.

One helper rather than a fixture: each test file composes its own app, and
this needs nothing but that file's test client and the caller's headers.
Every value is obviously fake. This repo is public.
"""

from __future__ import annotations

from typing import Any

#: The client every opened case is for unless a test says otherwise.
#: A name and nothing else — the one field a client requires — so the Debtor 1
#: the case opens with changes as little as possible about what the suites
#: that predate clients go on to assert.
CLIENT_BODY: dict[str, Any] = {"name": {"given": "Jordan", "surname": "Example"}}


def add_client(client: Any, headers: dict[str, str], **body: Any) -> str:
    """A new client in the caller's firm; its id."""
    response = client.post(
        "/v1/firm/clients", json={**CLIENT_BODY, **body}, headers=headers
    )
    assert response.status_code == 201, response.json()
    return str(response.json()["id"])


def with_client(
    client: Any, headers: dict[str, str], opening: dict[str, Any]
) -> dict[str, Any]:
    """`opening` (a `POST /v1/cases` body) for a freshly added client."""
    return {**opening, "client_ids": [add_client(client, headers)]}


def case_client_id(
    client: Any, headers: dict[str, str], case_id: str, role: str = "debtor_1"
) -> str:
    """The firm client the case's `role` debtor names."""
    response = client.get(f"/v1/cases/{case_id}/debtors", headers=headers)
    assert response.status_code == 200, response.json()
    return str(
        next(
            d["client_id"]
            for d in response.json()["debtors"]
            if d["filing_role"] == role
        )
    )


def portal_invite(
    client: Any,
    headers: dict[str, str],
    case_id: str,
    *,
    email: str,
    role: str = "debtor_1",
) -> str:
    """Invite the case's `role` debtor's client to the portal (#501) — first
    giving their record `email`, since the invitation reads it from there —
    and return the portal login's subject."""
    client_id = case_client_id(client, headers, case_id, role)
    record = client.get(f"/v1/firm/clients/{client_id}", headers=headers)
    assert record.status_code == 200, record.json()
    saved = client.put(
        f"/v1/firm/clients/{client_id}",
        json={**record.json(), "email": email},
        headers=headers,
    )
    assert saved.status_code == 200, saved.json()
    invited = client.post(
        f"/v1/firm/clients/{client_id}/portal/invitation", headers=headers
    )
    assert invited.status_code == 201, invited.json()
    return str(invited.json()["portal"]["subject"])


def claim_merge_after_read(
    monkeypatch: Any, firms: Any, *, firm_id: str, merged_id: str, survivor_id: str
) -> None:
    """The merge race, made deterministic: the FIRST read of `merged_id`
    answers the client as it stood — active — and then a merge of it into
    `survivor_id` claims both rows, before the route's write runs. What the
    route read is now stale, and only the write's own condition on the
    client row can refuse it (`insolvia_core.client_merge`)."""
    read = firms.get_client
    claimed: list[bool] = []

    def get_client(firm: str, client_id: str) -> Any:
        found = read(firm, client_id)
        if client_id == merged_id and not claimed:
            claimed.append(True)
            assert firms.claim_client_merge(
                firm_id, merged_id=merged_id, survivor_id=survivor_id
            )
        return found

    monkeypatch.setattr(firms, "get_client", get_client)
