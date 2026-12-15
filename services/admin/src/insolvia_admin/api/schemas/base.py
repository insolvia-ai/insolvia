"""The base of every request and response model (ADR 0031).

The tenant API's `schemas/base.py` owns the full argument; this is the
admin service's copy (it may not import `insolvia_api`). In short: snake_case
in Python, camelCase on the wire; `x: T | None` is always sent, `x: T | None =
None` is left out unless the route sets it; unknown request keys are ignored.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class WireModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_alias=True,
        validate_by_name=True,
        serialize_by_alias=True,
        extra="ignore",
        frozen=True,
    )


class SnakeWireModel(BaseModel):
    """For the shapes core stores and sends in snake_case already (an
    address's `postal_code`, a signature block's `bar_number`)."""

    model_config = ConfigDict(extra="ignore", frozen=True)
