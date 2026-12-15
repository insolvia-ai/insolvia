"""`GET /v1/courts` — the court registry as a picker reads it."""

from __future__ import annotations

from insolvia_api.api.schemas.base import SnakeWireModel, WireModel


class Courthouse(SnakeWireModel):
    """Snake_case on the wire, as the registry stores it."""

    name: str
    line1: str
    line2: str | None
    city: str
    state: str
    postal_code: str


class County(WireModel):
    name: str
    fips: str


class Division(WireModel):
    code: str
    name: str
    # A fact's value rides beside its status: the client renders an
    # unverified office code as one, and null as "not yet known".
    office_code: str | None
    office_code_verified: bool
    courthouse: Courthouse | None
    counties: list[County]


class CaseUpload(WireModel):
    """Whether the court's Case Upload is proven, so a screen can say "not
    yet proven for this court"."""

    status: str
    verified_at: str | None


class District(WireModel):
    code: str
    court_id: str | None
    name: str
    state: str
    circuit: int
    website: str
    divisions: list[Division]
    case_upload: CaseUpload


class CourtsRelease(WireModel):
    release_id: str
    effective_date: str
    districts: list[District]
