"""The admin app: FastAPI (ADR 0031), the same shape as the tenant API's
app_factory, which owns the fuller argument for each piece.

What runs here, once: CORS, the request log and its timing, the error map
(api/errors.py) and the last-resort 500.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import FastAPI, Request, Response
from fastapi.dependencies.models import Dependant
from fastapi.exceptions import RequestValidationError
from fastapi.openapi.utils import get_openapi
from fastapi.routing import APIRoute
from insolvia_core.auth import AuthenticationError
from insolvia_core.errors import ApiError

from insolvia_admin import __version__
from insolvia_admin.api.auth import staff_principal
from insolvia_admin.api.dependencies import AdminDependencies
from insolvia_admin.api.errors import (
    INTERNAL,
    UNAUTHORIZED,
    ErrorBody,
    body_json,
    error_response,
)
from insolvia_admin.api.routes import firms, health
from insolvia_admin.api.routing import WireJSONResponse
from insolvia_admin.core.cors import origin_allowed

logger = logging.getLogger(__name__)

# One JSON line per request, metadata only — same GLBA-shaped rule as the
# tenant API, and stricter stakes: this service's requests name firms across
# every tenant.
request_logger = logging.getLogger("insolvia_admin.request")

ROUTERS = (firms.router, health.router)

DESCRIPTION = """The Insolvia admin service: cross-tenant firm administration
for Insolvia staff. Its one client is the admin portal; prod does not serve
this page.

Staff routes take a Google Workspace **ID** token as
`Authorization: Bearer <token>`. Every error is `ErrorBody`:
`{error, message}`, or `{error, fields}` for per-field failures."""

# What a request body that is not a JSON object answered before the models.
BODY_REQUIRED = {"body": "A JSON object body is required."}


def create_app(dependencies: AdminDependencies) -> FastAPI:
    config = dependencies.config
    app = FastAPI(
        title="Insolvia admin API",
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
    # Flask never redirected a trailing slash; neither does this.
    app.router.redirect_slashes = False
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
        # Never FastAPI's 422: a request that fails its model is a 400 in the
        # shape every other refusal has.
        assert isinstance(error, RequestValidationError)
        return WireJSONResponse(body_json(validation_body(error)), status_code=400)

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
            # A CORS preflight is answered here, for every path, as Flask's
            # automatic OPTIONS did.
            response = Response(status_code=200)
        else:
            try:
                response = await call_next(request)
            except Exception:
                logger.exception("unexpected Insolvia admin failure")
                response = WireJSONResponse(body_json(INTERNAL), status_code=500)

        # CORS: exact-origin allowlist, echoed never wildcarded — the tenant
        # API's app_factory owns the full argument. The method list matches
        # this service's surface (no PUT or DELETE routes exist here yet;
        # adding one means adding its method HERE too, or the browser never
        # sends the request at all).
        vary = [v.strip() for v in response.headers.get("Vary", "").split(",") if v]
        if "Origin" not in vary:
            response.headers["Vary"] = ", ".join([*vary, "Origin"])
        if origin and origin_allowed(config, origin):
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Methods"] = (
                "GET, POST, PATCH, OPTIONS"
            )
            response.headers["Access-Control-Allow-Headers"] = (
                "Content-Type, Authorization"
            )
            response.headers["Access-Control-Max-Age"] = "600"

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

    return app


def api_routes() -> list[APIRoute]:
    """Every route, as its module declared it (read from ROUTERS: FastAPI
    keeps an included router nested rather than copying its routes up)."""
    return [
        route
        for router in ROUTERS
        for route in router.routes
        if isinstance(route, APIRoute)
    ]


def validation_body(error: RequestValidationError) -> ErrorBody:
    """One body for the first failure. A body that is not a JSON object at
    all keeps the per-field answer the Flask routes gave it."""
    first = error.errors()[0] if error.errors() else {}
    location = tuple(first.get("loc", ()))
    if location in (("body",), ()) or first.get("type") == "json_invalid":
        return ErrorBody(error="ValidationError", fields=BODY_REQUIRED)
    where = ".".join(str(part) for part in location[1:])
    return ErrorBody(
        error="ValidationError", message=f"{where}: {first.get('msg', 'invalid')}"
    )


def dependency_calls(dependant: Dependant) -> set[object]:
    """Every callable in a route's dependency tree."""
    found: set[object] = set()
    for sub in dependant.dependencies:
        found.add(sub.call)
        found |= dependency_calls(sub)
    return found


_ERROR_REF = {"$ref": "#/components/schemas/ErrorBody"}


def _error(description: str) -> dict[str, Any]:
    return {
        "description": description,
        "content": {"application/json": {"schema": _ERROR_REF}},
    }


def spec(app: FastAPI) -> dict[str, Any]:
    """`app.openapi()`, saying what the app really answers: a request that
    fails validation is a 400 `ErrorBody`, never FastAPI's 422, and a staff
    route declares its 401 without each route repeating it."""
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
            if staff_principal in calls:
                responses.setdefault("401", _error("no valid staff ID token"))
    schemas = document.setdefault("components", {}).setdefault("schemas", {})
    for name in ("HTTPValidationError", "ValidationError"):
        schemas.pop(name, None)
    schemas["ErrorBody"] = ErrorBody.model_json_schema(
        by_alias=True, ref_template="#/components/schemas/{model}"
    )
    app.openapi_schema = document
    return document
