from __future__ import annotations

from fastapi import APIRouter

from insolvia_api import __version__
from insolvia_api.api.dependencies import Deps
from insolvia_api.api.routing import WireRoute
from insolvia_api.api.schemas.health import Health
from insolvia_api.core.config import SERVICE_NAME

router = APIRouter(route_class=WireRoute, tags=["health"])


@router.get("/health")
def health(deps: Deps) -> Health:
    return Health(
        status="ok",
        service=SERVICE_NAME,
        version=__version__,
        environment=deps.config.environment,
    )
