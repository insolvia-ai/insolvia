"""`GET /health`."""

from __future__ import annotations

from typing import Literal

from insolvia_api.api.schemas.base import WireModel


class Health(WireModel):
    status: Literal["ok"]
    service: str
    version: str
    environment: str
