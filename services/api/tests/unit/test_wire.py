"""The FastAPI conventions every migrated route relies on (ADR 0031;
services/api/CLAUDE.md, "Routes and wire models")."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient
from insolvia_api import openapi_doc
from insolvia_api.api.app_factory import ROUTERS, api_routes, create_app
from insolvia_api.api.errors import ErrorBody, body_json
from insolvia_api.api.routing import WireJSONResponse, WireRoute
from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.me import Me
from insolvia_api.core.config import load_config


def test_every_route_is_a_wire_route():
    # A plain APIRoute would send `null` for every unset optional field.
    built_otherwise = [
        f"{route.path}"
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
    # would become the generated TypeScript type's: give each model its own.
    schemas = json.loads(openapi_doc.generate())["components"]["schemas"]
    assert [name for name in schemas if "__" in name] == []


def test_the_wire_bytes_are_sorted_compact_ascii_and_end_in_a_newline():
    body = ErrorBody(error="ValidationError", fields={"email": "Résumé ≠ email"})

    assert WireJSONResponse(body_json(body)).body == (
        b'{"error":"ValidationError",'
        b'"fields":{"email":"R\\u00e9sum\\u00e9 \\u2260 email"}}\n'
    )


def test_an_unset_optional_field_is_left_out_and_a_set_none_is_sent():
    me = Me(subject="s", username=None, client_id="c", scopes=[], expires_at=None)
    wire = me.model_dump(by_alias=True, exclude_unset=True)

    assert wire["username"] is None
    assert "firm" not in wire


def test_wire_names_are_camel_case_and_either_spelling_is_read():
    class Sample(WireModel):
        first_name: str | None = None

    assert Sample.model_validate({"firstName": "Ada"}).first_name == "Ada"
    assert Sample.model_validate({"first_name": "Ada"}).first_name == "Ada"
    assert Sample(first_name="Ada").model_dump(by_alias=True) == {"firstName": "Ada"}


def test_a_failed_model_is_a_400_in_the_error_shape(client):
    response = client.post("/v1/waitlist", json={"name": 7})

    assert response.status_code == 400
    assert response.json() == {
        "error": "ValidationError",
        "message": "name: Input should be a valid string",
    }


@pytest.mark.parametrize("path", ["/v1/no-such-thing", "/v1/cases/"])
def test_a_path_no_route_has_is_a_404_in_the_error_shape(client, path):
    # A trailing slash is a different path, not a redirect.
    response = client.get(path)

    assert response.status_code == 404
    assert response.json() == {"error": "NotFoundError", "message": "no such route"}


def test_a_method_the_route_does_not_take_is_a_405_in_the_error_shape(client):
    response = client.put("/health")

    assert response.status_code == 405
    assert response.headers["Allow"] == "GET"
    assert response.json() == {
        "error": "MethodNotAllowed",
        "message": "method not allowed on this route",
    }


def test_a_preflight_is_answered_though_no_route_takes_options():
    # The router would answer OPTIONS 405, and the browser would never send
    # the PATCH.
    response = TestClient(create_app(_deps())).options(
        "/v1/me",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "PATCH",
        },
    )

    assert response.status_code == 200
    assert "PATCH" in response.headers["Access-Control-Allow-Methods"]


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


def _deps(environ=None):
    from insolvia_api.adapters.memory.mailer_client import InMemoryMailerClient
    from insolvia_api.adapters.memory.waitlist_store import MemoryWaitlistStore
    from insolvia_api.api.dependencies import ApiDependencies

    return ApiDependencies(
        config=load_config(environ or {}),
        waitlist_store=MemoryWaitlistStore(),
        mailer=InMemoryMailerClient(),
    )
