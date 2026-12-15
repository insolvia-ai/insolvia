from __future__ import annotations

from fastapi import APIRouter

from insolvia_admin.api.dependencies import Deps
from insolvia_admin.api.routing import WireRoute
from insolvia_admin.api.schemas.health import Health

router = APIRouter(route_class=WireRoute, tags=["health"])


@router.get("/health")
def health(deps: Deps) -> Health:
    """Deliberately public — the deploy workflow's smoke check curls it and
    asserts the environment, before any staff token exists in CI."""
    return Health(status="ok", environment=deps.config.environment)
