"""The FastAPI conventions every route relies on (ADR 0031;
services/admin/CLAUDE.md, "Routes and wire models")."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient
from insolvia_admin import openapi_doc
from insolvia_admin.adapters.memory.audit_log import MemoryAuditLog
from insolvia_admin.api.app_factory import ROUTERS, api_routes, create_app
from insolvia_admin.api.dependencies import AdminDependencies
from insolvia_admin.api.errors import UNAUTHORIZED, body_json
from insolvia_admin.api.routing import WireJSONResponse, WireRoute
from insolvia_admin.core.config import load_config
from insolvia_core.adapters.memory.firm_store import MemoryFirmStore
from insolvia_core.adapters.memory.user_directory import MemoryUserDirectory
from insolvia_core.firms import (
    apply_firm_changes,
    apply_user_changes,
    firm_json,
    firm_user_json,
    parse_firm_update,
    parse_firm_user_update,
)


def test_every_route_is_a_wire_route():
    # A plain APIRoute would send `null` for every unset optional field.
    built_otherwise = [
        route.path
        for router in ROUTERS
        for route in router.routes
        if not isinstance(route, WireRoute)
    ]
    assert not built_otherwise


def test_every_route_declares_its_response_model():
    missing = [
        f"{sorted(route.methods)} {route.path}"
        for route in api_routes()
        if route.response_model is None and route.status_code != 204
    ]
    assert not missing


def test_no_two_wire_models_share_a_name():
    # FastAPI renames a clash to `module__Name` in the spec, and that name
    # would become the admin portal's generated TypeScript type's.
    schemas = json.loads(openapi_doc.generate())["components"]["schemas"]
    assert [name for name in schemas if "__" in name] == []


def test_the_401_is_the_flask_body_byte_for_byte(client):
    response = client.get("/v1/firms")

    assert response.status_code == 401
    assert response.content == (
        b'{"error":"Unauthorized","message":"authentication required"}\n'
    )
    assert response.content == WireJSONResponse(body_json(UNAUTHORIZED)).body


@pytest.mark.parametrize("body", [None, b"[1, 2]", b"not json"])
def test_a_body_that_is_not_an_object_is_the_per_field_400(client, staff_headers, body):
    response = client.post(
        "/v1/firms",
        content=body,
        headers={**staff_headers, "Content-Type": "application/json"},
    )

    assert response.status_code == 400
    assert response.json() == {
        "error": "ValidationError",
        "fields": {"body": "A JSON object body is required."},
    }


def test_a_mistyped_field_is_a_400_in_the_error_shape(client, staff_headers):
    response = client.patch("/v1/firms/any", json={"status": 7}, headers=staff_headers)

    assert response.status_code == 400
    assert response.json()["error"] == "ValidationError"


def test_a_preflight_is_answered_for_an_allowed_origin(client):
    response = client.options(
        "/v1/firms/any",
        headers={
            "Origin": "http://localhost:3100",
            "Access-Control-Request-Method": "PATCH",
        },
    )

    assert response.status_code == 200
    assert response.headers["Access-Control-Allow-Origin"] == "http://localhost:3100"
    assert "PATCH" in response.headers["Access-Control-Allow-Methods"]


def test_a_foreign_origin_gets_no_cors_headers(client):
    response = client.get("/health", headers={"Origin": "https://evil.example"})

    assert "Access-Control-Allow-Origin" not in response.headers
    assert "Origin" in response.headers["Vary"]


@pytest.mark.parametrize(
    ("environment", "served"), [("staging", 200), ("production", 404)]
)
def test_docs_are_served_except_in_production(environment, served):
    app = create_app(_deps({"INSOLVIA_ENV": environment}))

    assert TestClient(app).get("/docs").status_code == served
    assert TestClient(app).get("/openapi.json").status_code == served


def test_api_docs_can_be_switched_off_anywhere():
    app = create_app(_deps({"INSOLVIA_ENV": "staging", "API_DOCS": "off"}))

    assert TestClient(app).get("/docs").status_code == 404


def _deps(environ):
    return AdminDependencies(
        config=load_config(environ),
        jwks_provider=None,
        firm_store=MemoryFirmStore(),
        user_directory=MemoryUserDirectory(),
        audit_log=MemoryAuditLog(),
    )


def test_the_firm_and_user_bodies_are_cores_json_exactly(
    client, staff_headers, firm_store
):
    # Every optional block set, so a model that drops or renames a member
    # (the snake_case letterhead and signature block above all) fails here.
    provisioned = client.post(
        "/v1/firms",
        json={
            "name": "Example & Partners",
            "admin": {
                "email": "admin@example.test",
                "firstName": "Alice",
                "lastName": "Attorney",
            },
        },
        headers=staff_headers,
    ).json()
    firm_id = provisioned["firm"]["id"]
    address = {
        "line1": "1 Example St",
        "city": "Exampleton",
        "state": "NY",
        "postal_code": "10001",
    }
    firm = apply_firm_changes(
        firm_store.get_firm(firm_id),
        parse_firm_update(
            {
                "letterhead": {
                    "name": "Example & Partners",
                    "address": address,
                    "phone": "555-0100",
                }
            }
        ),
    )
    firm_store.update_firm(firm)
    (user,) = firm_store.list_users(firm_id)
    user = apply_user_changes(
        user,
        parse_firm_user_update(
            {
                "signatureBlock": {
                    "bar_number": "0000000",
                    "bar_state": "NY",
                    "address": address,
                }
            }
        ),
    )
    firm_store.update_user(user)

    read = client.get(f"/v1/firms/{firm_id}", headers=staff_headers).json()
    users = client.get(f"/v1/firms/{firm_id}/users", headers=staff_headers).json()

    assert read == {**firm_json(firm), "userCount": 1}
    assert read["letterhead"]["address"]["postal_code"] == "10001"
    assert users == {"users": [firm_user_json(user)]}
    assert users["users"][0]["signatureBlock"]["bar_number"] == "0000000"
    assert provisioned["admin"].keys() == firm_user_json(user).keys()


def test_status_literals_are_cores_closed_sets():
    # The spec's enums are what the admin portal's generated types narrow to.
    from typing import get_args

    from insolvia_admin.api.schemas.firms import Firm, FirmUser
    from insolvia_core.firms import FIRM_STATUSES, USER_STATUSES

    assert get_args(Firm.model_fields["status"].annotation) == FIRM_STATUSES
    assert get_args(FirmUser.model_fields["status"].annotation) == USER_STATUSES
