"""`POST /v1/waitlist`."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class WaitlistSubmission(WireModel):
    """The marketing form's fields. Typed, not ruled: which are required and
    how long each may be is `core.waitlist.parse_waitlist_submission`'s, whose
    per-field messages the form shows (a `{error, fields}` 400)."""

    name: str | None = None
    firm: str | None = None
    email: str | None = None
    current_software: str | None = None
    message: str | None = None
    # The serving host the marketing SSR action reports, not visitor input.
    host: str | None = None


class WaitlistReceipt(WireModel):
    id: str
    submitted_at: str
