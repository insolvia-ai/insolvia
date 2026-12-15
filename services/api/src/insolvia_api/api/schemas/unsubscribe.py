"""`POST /v1/unsubscribe`."""

from __future__ import annotations

from typing import Literal

from insolvia_api.api.schemas.base import WireModel


class UnsubscribeRequest(WireModel):
    # Optional here so its absence is the route's "token is required".
    token: str | None = None


class Unsubscribed(WireModel):
    """Always the same body: it says nothing about the address."""

    status: Literal["unsubscribed"]
