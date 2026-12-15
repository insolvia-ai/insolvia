"""Every error body this service answers, and the one map from exception to
body — the same bodies the Flask handlers sent, byte for byte.

The order is most-specific-first and load-bearing: every class below is an
`ApiError`.
"""

from __future__ import annotations

from typing import Any

from insolvia_core.errors import (
    ApiError,
    ConflictError,
    FieldValidationError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
)

from insolvia_admin.api.schemas.base import WireModel


class ErrorBody(WireModel):
    """`{error, message}` or, for per-field failures, `{error, fields}`.

    `error` is a stable code a client branches on (`ValidationError`,
    `NotFoundError`, `Unauthorized`, …); `message` is for people; `fields`
    maps a request's JSON field names to the message shown beside each.
    """

    error: str
    fields: dict[str, str] | None = None
    message: str | None = None


# One body for every 401 — which check failed stays in the log.
UNAUTHORIZED = ErrorBody(error="Unauthorized", message="authentication required")
INTERNAL = ErrorBody(error="InternalError", message="request failed")


def error_response(error: ApiError) -> tuple[int, ErrorBody]:
    """The status and body for an expected failure."""
    if isinstance(error, FieldValidationError):
        return 400, ErrorBody(error="ValidationError", fields=error.fields)
    if isinstance(error, ValidationError):
        return 400, ErrorBody(error="ValidationError", message=str(error))
    if isinstance(error, ConflictError):
        return 409, ErrorBody(error="ConflictError", message=str(error))
    if isinstance(error, ForbiddenError):
        return 403, ErrorBody(error="ForbiddenError", message=str(error))
    if isinstance(error, NotFoundError):
        return 404, ErrorBody(error="NotFoundError", message=str(error))
    return 400, ErrorBody(error=error.__class__.__name__, message=str(error))


def body_json(body: ErrorBody) -> dict[str, object]:
    """The body as the wire carries it: unset members left out."""
    return body.model_dump(by_alias=True, exclude_unset=True)


_DESCRIPTIONS = {
    404: "not found",
    409: "the resource's state does not admit the request",
}


def responses(*statuses: int) -> dict[int | str, dict[str, Any]]:
    """The error responses a route declares beyond what the spec derives (a
    body's 400, a staff route's 401 — app_factory.spec)."""
    return {
        status: {"model": ErrorBody, "description": _DESCRIPTIONS[status]}
        for status in statuses
    }
