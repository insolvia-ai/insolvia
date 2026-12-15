"""Every error body this API answers, and the one map from exception to body.

Used by the app's exception handlers (`app_factory.py`), so every route
answers a refusal in the same shape (ADR 0031).

The order is most-specific-first and it is load-bearing: every class below is
an `ApiError`, and `ReauthenticationRequiredError` is a `ForbiddenError`. An
entry placed after its base class would never be reached.
"""

from __future__ import annotations

from typing import Any

from insolvia_core.auth import ReauthenticationRequiredError
from insolvia_core.errors import (
    ApiError,
    ConflictError,
    FieldValidationError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
)

from insolvia_api.api.schemas.base import WireModel


class ErrorBody(WireModel):
    """`{error, message}` or, for per-field failures, `{error, fields}`.

    `error` is a stable code a client branches on (`ValidationError`,
    `NotFoundError`, `Unauthorized`, `ReauthenticationRequired`, …);
    `message` is for people. `fields` maps a request's JSON field names to
    the message the marketing form shows beside each input.
    """

    error: str
    fields: dict[str, str] | None = None
    message: str | None = None


# One body for every 401. The caller learns "unauthorized"; which check failed
# stays in the log, where only we can read it.
UNAUTHORIZED = ErrorBody(error="Unauthorized", message="authentication required")
INTERNAL = ErrorBody(error="InternalError", message="request failed")
# What the router itself answers: a path no route has, and a route asked for a
# method it does not take (app_factory.py).
NO_ROUTE = ErrorBody(error="NotFoundError", message="no such route")
METHOD_NOT_ALLOWED = ErrorBody(
    error="MethodNotAllowed", message="method not allowed on this route"
)


def error_response(error: ApiError) -> tuple[int, ErrorBody]:
    """The status and body for an expected failure."""
    if isinstance(error, FieldValidationError):
        return 400, ErrorBody(error="ValidationError", fields=error.fields)
    if isinstance(error, ValidationError):
        return 400, ErrorBody(error="ValidationError", message=str(error))
    if isinstance(error, ConflictError):
        return 409, ErrorBody(error="ConflictError", message=str(error))
    if isinstance(error, ReauthenticationRequiredError):
        # Its own code because its remedy differs from every other 403's: not
        # a permission to ask an admin for, but a fresh sign-in
        # (`prompt=login`) the client can start itself (ADR 0024).
        return 403, ErrorBody(error="ReauthenticationRequired", message=str(error))
    if isinstance(error, ForbiddenError):
        # 403 rather than 404: a fact about the caller's own account, not
        # somebody else's data (core/errors.py argues the distinction).
        return 403, ErrorBody(error="ForbiddenError", message=str(error))
    if isinstance(error, NotFoundError):
        return 404, ErrorBody(error="NotFoundError", message=str(error))
    return 400, ErrorBody(error=error.__class__.__name__, message=str(error))


def body_json(body: ErrorBody) -> dict[str, object]:
    """The body as the wire carries it: unset members left out."""
    return body.model_dump(by_alias=True, exclude_unset=True)


_DESCRIPTIONS = {
    400: "invalid request",
    404: "not found, or not the caller's to see",
    409: "the resource's state does not admit the request",
    500: "request failed",
}


def responses(*statuses: int) -> dict[int | str, dict[str, Any]]:
    """The error responses a route declares beyond what the spec derives (a
    body's 400, a signed-in route's 401 and 403 — app_factory.spec):
    `responses=responses(404, 409)`."""
    return {
        status: {"model": ErrorBody, "description": _DESCRIPTIONS[status]}
        for status in statuses
    }
