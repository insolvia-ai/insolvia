"""`GET /health`."""

from __future__ import annotations

from typing import Literal

from insolvia_admin.api.schemas.base import WireModel


class Health(WireModel):
    status: Literal["ok"]
    environment: str
