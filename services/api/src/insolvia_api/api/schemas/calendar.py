"""The calendar read and the feed token."""

from __future__ import annotations

from pydantic import Field

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.events import Event


class CalendarWindow(WireModel):
    # `from` is a Python keyword.
    from_: str = Field(serialization_alias="from")
    to: str
    events: list[Event]


class CalendarFeedToken(WireModel):
    """The secret, returned ONCE, inside the feed URL; only its hash is
    stored."""

    token: str
    feed_path: str
