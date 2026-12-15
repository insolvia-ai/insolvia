"""`GET /v1/cases/{caseId}/liens` — core/liens.liens_json's shape. Money is
a two-place string; an unknown member is absent, never null."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class ClaimLien(WireModel):
    claim_id: str
    senior_liens: str
    unsecured_source: str
    asset_id: str | None = None
    lien_position: int | None = None
    amount: str | None = None
    collateral_description: str | None = None
    collateral_value: str | None = None
    secured_amount: str | None = None
    unsecured_amount: str | None = None


class AssetLiens(WireModel):
    asset_id: str
    claim_ids: list[str]
    secured_total: str


class Liens(WireModel):
    claims: list[ClaimLien]
    assets: list[AssetLiens]
