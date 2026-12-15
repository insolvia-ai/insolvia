"""The API app: FastAPI, with the not-yet-migrated Flask app mounted beneath
it (ADR 0031).

A request is matched against the FastAPI routes first; a path none of them
claims falls through to the Flask app (`flask_app.py`) through a2wsgi. So a
route group moves by registering its router here and deleting its blueprint
there, and every PR in between still answers every route.

What runs here, once, for both apps: CORS, the request log and its timing,
and the last-resort 500. What runs per app: the error handlers — the same
map (`api/errors.py`), so the bodies match.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from a2wsgi import WSGIMiddleware
from fastapi import FastAPI, Request, Response
from fastapi.dependencies.models import Dependant
from fastapi.exceptions import RequestValidationError
from fastapi.openapi.utils import get_openapi
from fastapi.routing import APIRoute
from insolvia_core.auth import AuthenticationError
from insolvia_core.errors import ApiError

from insolvia_api import __version__
from insolvia_api.api.auth import CLIENT, STAFF, member, staff_principal
from insolvia_api.api.client_auth import client, client_principal
from insolvia_api.api.dependencies import ApiDependencies
from insolvia_api.api.errors import (
    INTERNAL,
    UNAUTHORIZED,
    ErrorBody,
    body_json,
    error_response,
)
from insolvia_api.api.flask_app import create_flask_app
from insolvia_api.api.routes import (
    calendar,
    case_entities,
    case_lifecycle,
    case_summary,
    cases,
    courts,
    creditor_matrix,
    debtors,
    document_requests,
    documents,
    events,
    exemption_analysis,
    extraction_review,
    filing_approval,
    filing_credentials,
    filing_set,
    firm,
    firm_clients,
    firm_questionnaire,
    forms_hub,
    health,
    jobs,
    library_creditors,
    liens,
    me,
    means_test,
    notes,
    packets,
    plan,
    portal,
    portal_documents,
    portal_invitations,
    standards,
    tasks,
    unsubscribe,
    waitlist,
)
from insolvia_api.api.routing import WireJSONResponse
from insolvia_api.core.cors import origin_allowed

logger = logging.getLogger(__name__)

# One JSON line per request (see insolvia_api.core.logging). Request metadata
# only — method, path, status, duration — never bodies, query strings, or
# headers: this API will carry GLBA-protected client financial data, and for
# the waitlist specifically the submitted field values are PII that must
# never appear in a log line (only the server-generated id may).
request_logger = logging.getLogger("insolvia_api.request")

# One router per route module, in no meaningful order: FastAPI matches the
# first route whose path AND method fit, and none of these overlap.
ROUTERS = (
    calendar.router,
    case_entities.router,
    case_lifecycle.router,
    case_summary.router,
    cases.router,
    courts.router,
    creditor_matrix.router,
    debtors.router,
    document_requests.router,
    documents.router,
    events.router,
    exemption_analysis.router,
    extraction_review.router,
    filing_approval.router,
    filing_credentials.router,
    filing_set.router,
    firm.router,
    firm_clients.router,
    firm_questionnaire.router,
    forms_hub.router,
    health.router,
    jobs.router,
    library_creditors.router,
    liens.router,
    me.router,
    means_test.router,
    notes.router,
    packets.router,
    plan.router,
    portal.router,
    portal_documents.router,
    portal_invitations.router,
    standards.router,
    tasks.router,
    unsubscribe.router,
    waitlist.router,
)

DESCRIPTION = """The Insolvia API. The app and the admin portal call it; it is
not a public API, and prod does not serve this page.

Signed-in routes take the Cognito **access** token as
`Authorization: Bearer <token>`. Every error is `ErrorBody`:
`{error, message}`, or `{error, fields}` for per-field failures."""


def create_app(dependencies: ApiDependencies) -> FastAPI:
    config = dependencies.config
    app = FastAPI(
        title="Insolvia API",
        version=__version__,
        description=DESCRIPTION,
        default_response_class=WireJSONResponse,
        docs_url="/docs" if config.api_docs else None,
        openapi_url="/openapi.json" if config.api_docs else None,
        redoc_url=None,
    )
    app.state.dependencies = dependencies
    for router in ROUTERS:
        app.include_router(router)
    app.openapi = lambda: spec(app)  # type: ignore[method-assign]

    @app.exception_handler(ApiError)
    def api_error(request: Request, error: Exception) -> Response:
        assert isinstance(error, ApiError)
        status, body = error_response(error)
        return WireJSONResponse(body_json(body), status_code=status)

    @app.exception_handler(AuthenticationError)
    def unauthorized(request: Request, error: Exception) -> Response:
        # The dependency that raised it already logged the category.
        return WireJSONResponse(body_json(UNAUTHORIZED), status_code=401)

    @app.exception_handler(RequestValidationError)
    def invalid_request(request: Request, error: Exception) -> Response:
        # FastAPI's own 422 body never reaches a client: a request that fails
        # its model is a 400 in the shape every other refusal has.
        assert isinstance(error, RequestValidationError)
        body = ErrorBody(error="ValidationError", message=validation_message(error))
        return WireJSONResponse(body_json(body), status_code=400)

    @app.middleware("http")
    async def finalize(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        started = time.perf_counter()
        origin = request.headers.get("Origin")
        if (
            request.method == "OPTIONS"
            and "Access-Control-Request-Method" in request.headers
        ):
            # A CORS preflight is answered here, for every path. Behind the
            # Flask mount a FastAPI route's path would otherwise fall through
            # to Flask, which no longer has it, and 404.
            response = Response(status_code=200)
        else:
            try:
                response = await call_next(request)
            except Exception:
                logger.exception("unexpected Insolvia API failure")
                response = WireJSONResponse(body_json(INTERNAL), status_code=500)

        # --- CORS (issue #68): config-driven per-environment allowlist. ---
        # A matched Origin is echoed back exactly; anything else — including
        # a missing Origin — gets no Access-Control-* headers at all. The
        # desktop app sends no Origin (native client, CORS not in play) and
        # that must never become a reason to widen this to a wildcard. The
        # marketing SSR Lambda's server-to-server POST /v1/waitlist call
        # likewise sends no Origin, so www origins do not belong in the
        # allowlist either.
        vary = [v.strip() for v in response.headers.get("Vary", "").split(",") if v]
        if "Origin" not in vary:
            response.headers["Vary"] = ", ".join([*vary, "Origin"])
        if origin and origin_allowed(config, origin):
            response.headers["Access-Control-Allow-Origin"] = origin
            # DELETE is here for the document routes (issue 8.6) and PUT for
            # case assignment (PUT/DELETE /v1/cases/<id>/assignees/<subject>).
            # Both are non-simple methods, so a browser preflights them and a
            # missing entry is not a subtle degradation — it is the request
            # never being sent, with a CORS error in the console and a 200 in
            # our own logs for the OPTIONS.
            response.headers["Access-Control-Allow-Methods"] = (
                "GET, POST, PATCH, PUT, DELETE, OPTIONS"
            )
            response.headers["Access-Control-Allow-Headers"] = (
                "Content-Type, Authorization"
            )
            response.headers["Access-Control-Max-Age"] = "600"

        # --- Request log (issue #69): exactly one JSON line per request. ---
        request_logger.info(
            "request handled",
            extra={
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        return response

    # Last, so every FastAPI route above matches first. Kept on `state` for
    # the one test that walks both route tables (test_portal_routes.py).
    app.state.flask_app = create_flask_app(dependencies)
    # The router's DEFAULT, not a mount: a mount at "/" matches every path in
    # full and so outranks a FastAPI route that matches the path but not the
    # method — a DELETE on a moved path would reach Flask and 404 instead of
    # FastAPI's 405. No slash redirects either: Flask answers those paths.
    app.router.default = WSGIMiddleware(app.state.flask_app)  # type: ignore[assignment]
    app.router.redirect_slashes = False
    return app


def api_routes() -> list[APIRoute]:
    """Every FastAPI route, as its module declared it. Read from ROUTERS, not
    `app.routes`: FastAPI 0.168 keeps an included router nested rather than
    copying its routes up."""
    return [
        route
        for router in ROUTERS
        for route in router.routes
        if isinstance(route, APIRoute)
    ]


def validation_message(error: RequestValidationError) -> str:
    """One sentence for the first failure. A body that is not a JSON object
    at all keeps the message the Flask routes gave it."""
    first = error.errors()[0] if error.errors() else {}
    location = tuple(first.get("loc", ()))
    if location in (("body",), ()) or first.get("type") == "json_invalid":
        return "request body must be a JSON object"
    where = ".".join(str(part) for part in location[1:])
    return f"{where}: {first.get('msg', 'invalid')}"


def dependency_calls(dependant: Dependant) -> set[object]:
    """Every callable in a route's dependency tree."""
    found: set[object] = set()
    for sub in dependant.dependencies:
        found.add(sub.call)
        found |= dependency_calls(sub)
    return found


def principal_classes(dependant: Dependant) -> set[str]:
    """Which principal classes a route authenticates (`staff`, `client`).
    The FastAPI half of the check tests/unit/test_portal_routes.py makes over
    the Flask URL map."""
    calls = dependency_calls(dependant)
    classes = {STAFF: staff_principal, CLIENT: client_principal}
    return {name for name, call in classes.items() if call in calls}


_ERROR_REF = {"$ref": "#/components/schemas/ErrorBody"}


def _error(description: str) -> dict[str, Any]:
    return {
        "description": description,
        "content": {"application/json": {"schema": _ERROR_REF}},
    }


def spec(app: FastAPI) -> dict[str, Any]:
    """`app.openapi()`, saying what the app really answers: a request that
    fails validation is a 400 `ErrorBody`, never FastAPI's 422, and a signed-in
    route declares its 401 and 403 without each route repeating them."""
    if app.openapi_schema:
        return app.openapi_schema
    document = get_openapi(
        title=app.title,
        version=app.version,
        description=app.description,
        routes=app.routes,
    )
    for route in api_routes():
        calls = dependency_calls(route.dependant)
        for method in route.methods or ():
            operation = document["paths"][route.path_format][method.lower()]
            responses = operation["responses"]
            if responses.pop("422", None) is not None:
                responses.setdefault("400", _error("invalid request"))
            if staff_principal in calls or client_principal in calls:
                responses.setdefault("401", _error("no valid access token"))
            if member in calls or client in calls:
                responses.setdefault("403", _error("signed in, and not permitted"))
    schemas = document.setdefault("components", {}).setdefault("schemas", {})
    for name in ("HTTPValidationError", "ValidationError"):
        schemas.pop(name, None)
    schemas["ErrorBody"] = ErrorBody.model_json_schema(
        by_alias=True, ref_template="#/components/schemas/{model}"
    )
    app.openapi_schema = document
    return document
