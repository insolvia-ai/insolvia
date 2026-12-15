"""The two pieces every FastAPI route here is built from.

    from insolvia_api.api.routing import WireRoute

    router = APIRouter(route_class=WireRoute)

`WireRoute` serializes every response with `exclude_unset`, which is what
makes a wire model's `= None` default mean "left out" (schemas/base.py).
tests/unit/test_wire.py refuses a route built on anything else.

`max_body(limit)` refuses a body over `limit` bytes by its Content-Length —
`dependencies=[Depends(max_body(4 * 1024))]` on any route that takes one.

`WireJSONResponse` renders JSON byte-for-byte as Flask's `jsonify` did —
sorted keys, compact separators, ASCII escapes, a trailing newline — so a
route answers the same bytes before and after it moves (ADR 0031). It is the
app's default response class; a route never names it.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from insolvia_core.errors import ValidationError


class WireRoute(APIRoute):
    def __init__(self, path: str, endpoint: Callable[..., Any], **kwargs: Any) -> None:
        kwargs["response_model_exclude_unset"] = True
        super().__init__(path, endpoint, **kwargs)


class WireJSONResponse(JSONResponse):
    def render(self, content: Any) -> bytes:
        text = json.dumps(
            content, ensure_ascii=True, sort_keys=True, separators=(",", ":")
        )
        return f"{text}\n".encode()


def max_body(limit: int) -> Callable[[Request], None]:
    """A dependency: 400 when the declared body is over `limit` bytes. The cap
    is what keeps a body that is not the form at all from being handled."""

    def check(request: Request) -> None:
        length = request.headers.get("Content-Length", "")
        if length.isdigit() and int(length) > limit:
            raise ValidationError(f"request body exceeds {limit // 1024} KiB")

    return check
