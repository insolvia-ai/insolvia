"""`WireRoute` and `WireJSONResponse` — the tenant API's `api/routing.py`
owns the argument for both.

    router = APIRouter(route_class=WireRoute)

`WireRoute` serializes every response with `exclude_unset`, so a model's
`= None` default means "left out". `WireJSONResponse` renders JSON
byte-for-byte as Flask's `jsonify` did (sorted keys, compact, ASCII, a
trailing newline); it is the app's default response class.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute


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
