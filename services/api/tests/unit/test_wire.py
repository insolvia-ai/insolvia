"""The FastAPI conventions every migrated route relies on (ADR 0031;
services/api/CLAUDE.md, "Routes and wire models")."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient
from insolvia_api import openapi_doc
from insolvia_api.api.app_factory import ROUTERS, api_routes, create_app
from insolvia_api.api.errors import UNAUTHORIZED, ErrorBody, body_json
from insolvia_api.api.flask_app import create_flask_app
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


@pytest.mark.parametrize(
    "body",
    [
        UNAUTHORIZED,
        ErrorBody(error="ValidationError", fields={"email": "Résumé ≠ email"}),
        ErrorBody(error="NotFoundError", message="case not found"),
    ],
)
def test_an_error_body_is_byte_identical_to_flasks(body):
    flask = create_flask_app(_deps())
    with flask.app_context():
        expected = flask.json.response(body_json(body)).get_data()

    assert WireJSONResponse(body_json(body)).body == expected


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


def test_an_unmigrated_route_still_answers_through_the_flask_mount(client):
    # /v1/cases is still a Flask blueprint: its 401 proves the request
    # crossed the mount, and the body is the same model's.
    response = client.get("/v1/cases")

    assert response.status_code == 401
    assert response.content == WireJSONResponse(body_json(UNAUTHORIZED)).body


def test_a_preflight_for_a_fastapi_route_is_answered():
    # Behind the mount a FastAPI path would otherwise fall through to Flask
    # and 404, and the browser would never send the PATCH.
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
