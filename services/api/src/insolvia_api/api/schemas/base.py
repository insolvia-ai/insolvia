"""The base of every request and response model (ADR 0031).

**camelCase on the wire, snake_case in Python.** Fields are written
`first_name` and travel as `firstName`. A route constructs a model by field
name (`Me(first_name=...)`, which mypy checks); a request body is read by
either spelling, since validating by name is what makes that construction
work.

**Absent or null: the model says which.** A response leaves out every field
the route did not set (`WireRoute` serializes with `exclude_unset`), so:

    username: str | None          # required: always sent, null included
    firm: MeFirm | None = None    # defaulted: sent only when the route sets it

That reproduces the wire as it was before the models: `/v1/me` sends
`username: null` and leaves `firm` out for a caller in no firm. The one trap:
a NON-None default (`status: str = "ok"`) is also left out unless set. Wire
models take no defaults but `None`.

**Unknown request keys are ignored**, as every core parser does.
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
    """For the few shapes the wire carries in snake_case already — the stored
    item shapes core sends as-is (an address's `postal_code`, a signature
    block's `bar_number`). Same rules as WireModel, no aliasing."""

    model_config = ConfigDict(extra="ignore", frozen=True)
