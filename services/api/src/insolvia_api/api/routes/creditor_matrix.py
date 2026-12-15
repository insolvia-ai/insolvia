"""GET /v1/cases/<case_id>/creditor-matrix — the court's mailing list, or
every reason it cannot be produced yet (issue #94).

A synchronous endpoint on purpose: ADR 0015 keeps fast, deterministic work in
the lambdalith, and rendering a consumer case's creditor list into a few
kilobytes of text is exactly that. The generation itself is the pure function
in core/creditor_matrix.py, which 9.6's packet worker will import directly —
this route is only authorisation plus JSON.

The answer is 200 either way — a file, or a problem list — because both are
the same successful act: "generate the matrix" ran, and its outcome is the
resource. Refusing with a 4xx would make the problem report an error body,
and the problem report is precisely what the intake UI renders next to each
creditor so an attorney can fix the list.

The URL shares its prefix with the generic /v1/cases/<id>/<collection> routes
(api/routes/case_entities.py). It is not shadowed by them while they are
Flask (every FastAPI route matches first), and "creditor-matrix" is not a
registered collection anyway — but once they move, FastAPI matches in
registration order, so a static path like this one must be registered
before the dynamic `{collection}`.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.creditors import CREDITOR
from insolvia_core.errors import NotFoundError
from insolvia_core.firms import INTAKE, VIEW_ONLY

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute
from insolvia_api.api.schemas.creditor_matrix import CreditorMatrix
from insolvia_api.core.creditor_matrix import (
    format_for_court,
    generate_creditor_matrix,
    matrix_json,
)

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["creditor-matrix"])


@router.get("/v1/cases/{case_id}/creditor-matrix", responses=responses(404))
def creditor_matrix_route(
    case_id: str,
    accessor: Annotated[Accessor, Depends(permitted(INTAKE, VIEW_ONLY))],
    deps: Deps,
) -> CreditorMatrix:
    """Generate the matrix from the case's creditor records.

    VIEW_ONLY, not ADD_EDIT: generation writes nothing — it is a projection of
    records the caller can already read, exactly like listing the collection.

    The case lookup is the only authorisation there is, the same rule as every
    entity route: the entity store enforces nothing, and a foreign or unknown
    case answers the same 404 (the id-oracle argument in core/errors.py).
    """
    case_store, entity_store, access_log = (
        deps.case_store,
        deps.case_entity_store,
        deps.access_log,
    )
    if case_store is None or entity_store is None or access_log is None:
        raise RuntimeError("case store, entity store and access log are not composed")

    case = case_store.get(case_id, accessor=accessor)
    access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action="case.read",
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        raise NotFoundError("case not found")

    creditors = entity_store.list_for_case(case_id, CREDITOR)
    # The court's own format (issue #360): the registry's verified knobs for
    # the case's court, the common format for a case that predates it.
    matrix = generate_creditor_matrix(creditors, format_for_court(case.court))
    # GLBA: the case id and whether a file was produced. Never a creditor
    # name, a count, or a problem message — even the number of creditors
    # leaks how large somebody's schedule is.
    logger.info(
        "creditor matrix generated",
        extra={"case_id": case_id, "generated": matrix.content is not None},
    )
    return CreditorMatrix.model_validate(matrix_json(matrix))
