"""The generic case collections (issue #249): creditors, claims, assets,
employments, income summaries, households, expenses, dependents, codebtors and
SOFA entries — list, add, edit, remove, per case.

ONE SET OF ROUTES FOR ALL OF THEM, dispatched through core/case_collections.py.
The collections differ only in their body parser, which the EntityKind
carries; separate route modules would be a copy per collection of the same
authorisation sequence, which is that many chances to drop the case lookup
that is the only thing between one firm's schedules and another's.

The routes are registered PER COLLECTION, `/v1/cases/{case_id}/creditors` and
so on, from one loop over the registry — not as one `/{collection}` route.
Two reasons. Each collection gets its own body and response model in the
spec (`schemas/case_entities.py` derives them). And a FastAPI route is
matched before anything mounted beneath it, so a dynamic segment here would
swallow every static one still served by the Flask mount (`/jobs`,
`/packets`, …). An unknown collection is therefore the plain 404 any unknown
URL gets: which collections exist is public knowledge (they are in the
client), so there is nothing for the anti-oracle rule to protect.

POST mints the id; PUT replaces a record it already minted. There is no
upsert-by-client-id: a client cannot invent an entity id, for the same reason
document ids are server-minted — the id is the address provenance paths on
other records may use, and it must be one shape from one mint.

`amended` (issue #370) rides on every entity generically, alongside
`provenance` — `core/case_entities.py`'s own module explains why it is not a
per-body field. It is only meaningful once the case is FILED, which this
route is the one place that can check (`_refuse_amended_before_filed`): the
core parsers validate its shape only, and a write that sets it early is
refused with a 409, not silently dropped. A PUT that omits it keeps the
stored flag — it is not body data, so "replace the record whole" is about the
body and its provenance, not about this.
"""

from __future__ import annotations

import logging
from dataclasses import replace
from typing import Annotated, Any

from fastapi import APIRouter, Depends
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.case_collections import COLLECTIONS
from insolvia_core.case_entities import (
    CaseEntity,
    EntityDraft,
    EntityKind,
    create_entity,
    entity_json,
    parse_entity,
    replace_entity,
    require_server_sources_kept,
)
from insolvia_core.cases import Case, is_filed
from insolvia_core.errors import ConflictError, NotFoundError
from insolvia_core.firms import ADD_EDIT, INTAKE, VIEW_ONLY
from insolvia_core.ports import AccessLog, CaseEntityStore, CaseStore
from pydantic import BaseModel

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas.case_entities import CollectionModels, collection_models

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["case collections"])

# The debtor cap, for the debtor's reasons: a record plus a provenance entry
# per populated field, and provenance is roughly as big as the data it
# describes. The largest bodies here (a claim with notice parties, a SOFA
# business connection) are still smaller than a debtor with its alias list.
MAX_REQUEST_BYTES = 256 * 1024

Reader = Annotated[Accessor, Depends(permitted(INTAKE, VIEW_ONLY))]
Writer = Annotated[Accessor, Depends(permitted(INTAKE, ADD_EDIT))]


def _stores(deps: ApiDependencies) -> tuple[CaseStore, CaseEntityStore, AccessLog]:
    if (
        deps.case_store is None
        or deps.case_entity_store is None
        or deps.access_log is None
    ):
        raise RuntimeError("case store, entity store and access log are not composed")
    return deps.case_store, deps.case_entity_store, deps.access_log


def _reachable_case_or_404(
    deps: ApiDependencies, accessor: Accessor, case_id: str, action: str
) -> Case:
    """Resolve the case first, and record the attempt either way.

    EVERY entity route goes through here, because this is the only
    authorisation check there is: `CaseEntityStore` takes no accessor and
    enforces nothing (see its Protocol for why one authorisation path beats
    two). A route that skipped this would read another firm's creditor
    schedule with no error anywhere.

    Returns the resolved case — a write route needs its `status` to decide
    whether `amended` may be set (see `_refuse_amended_before_filed`).
    """
    case_store, _, access_log = _stores(deps)
    case = case_store.get(case_id, accessor=accessor)
    access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action=action,
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        # Identical to a case that does not exist — core/errors.py explains why
        # distinguishing them turns this into an id oracle.
        raise NotFoundError("case not found")
    return case


def _refuse_amended_before_filed(case: Case, draft: EntityDraft[Any]) -> None:
    """The `amended` flag (issue #370) is only meaningful once a case is
    filed — an item cannot be an AMENDMENT to a schedule that has never been
    filed in the first place. REFUSED, not silently ignored: dropping the
    flag would leave a client believing `amended: true` was stored when it
    was not, the same trap `parse_dependent`'s name field and
    `case_entities.py`'s provenance invariants both refuse to set. A
    `ConflictError` (409) rather than a 400 — the request is well-formed, the
    resource just is not in a state that admits it, exactly `ConflictError`'s
    own docstring."""
    if draft.amended and not is_filed(case.status):
        raise ConflictError(
            "amended can only be set once the case is filed — this case's "
            f"status is {case.status!r}."
        )


def _entity_or_404(
    deps: ApiDependencies, case_id: str, kind: EntityKind[Any], entity_id: str
) -> CaseEntity[Any]:
    """One record of an already-authorised case. The case id is half the
    store's key, so an entity id belonging to another case answers the same
    404 as one that never existed — the second half of the id-oracle
    argument."""
    _, entity_store, _ = _stores(deps)
    entity = entity_store.get(case_id, kind, entity_id)
    if entity is None:
        raise NotFoundError("record not found")
    return entity


def _log_saved(case_id: str, kind: EntityKind[Any], entity_id: str) -> None:
    """GLBA: ids and the collection name. Never a creditor's name, an amount,
    or a field count — even the number of populated fields leaks how much of
    someone's schedule is filled in."""
    logger.info(
        "case entity saved",
        extra={"case_id": case_id, "collection": kind.collection, "id": entity_id},
    )


def _register(kind: EntityKind[Any], models: CollectionModels) -> None:
    """The five routes of one collection. Each endpoint's `body` is annotated
    `BaseModel` for mypy and given the collection's own draft model for
    FastAPI, which reads the annotation at registration."""
    collection = f"/v1/cases/{{case_id}}/{kind.collection}"
    record = f"{collection}/{{entity_id}}"
    capped = [Depends(max_body(MAX_REQUEST_BYTES))]

    def create(
        case_id: str, body: BaseModel, accessor: Writer, deps: Deps
    ) -> BaseModel:
        """Add one record to the collection. The server mints the id and
        returns the stored record, provenance and all."""
        _, entity_store, _ = _stores(deps)
        # Body BEFORE ownership — the same deliberate inversion as the debtor
        # and document routes: a 400 says "your JSON is wrong", not "that case
        # exists", and the access log then only records requests that
        # actually reached the case.
        draft = parse_entity(kind, body.model_dump(exclude_unset=True))
        # A new record keeps nothing, so it can claim no server-minted source
        # — `client_answered` comes only from accepting a portal answer.
        require_server_sources_kept(draft, None)
        case = _reachable_case_or_404(deps, accessor, case_id, "case.update")
        _refuse_amended_before_filed(case, draft)

        entity = create_entity(kind, draft, case_id=case_id)
        entity_store.create(entity)
        _log_saved(case_id, kind, entity.id)
        return models.entity.model_validate(entity_json(entity))

    def list_(case_id: str, accessor: Reader, deps: Deps) -> BaseModel:
        """Every record of the collection in one case, in creation order —
        the order the rows were added, which holds still while someone works
        down the schedule."""
        _, entity_store, _ = _stores(deps)
        _reachable_case_or_404(deps, accessor, case_id, "case.read")
        entities = entity_store.list_for_case(case_id, kind)
        return models.listing.model_validate(
            {kind.collection: [entity_json(e) for e in entities]}
        )

    def get(case_id: str, entity_id: str, accessor: Reader, deps: Deps) -> BaseModel:
        _reachable_case_or_404(deps, accessor, case_id, "case.read")
        entity = _entity_or_404(deps, case_id, kind, entity_id)
        return models.entity.model_validate(entity_json(entity))

    def put(
        case_id: str, entity_id: str, body: BaseModel, accessor: Writer, deps: Deps
    ) -> BaseModel:
        """Replace one record, whole.

        PUT rather than PATCH for invariant 1's reason (see parse_debtor):
        "every populated field carries provenance" can only be checked
        against a complete record. 404 rather than upsert for a missing id:
        ids are server-minted, so an id this store has never seen is a client
        error, not a creation.
        """
        _, entity_store, _ = _stores(deps)
        payload = body.model_dump(exclude_unset=True)
        draft = parse_entity(kind, payload)
        case = _reachable_case_or_404(deps, accessor, case_id, "case.update")
        _refuse_amended_before_filed(case, draft)

        stored = _entity_or_404(deps, case_id, kind, entity_id)
        require_server_sources_kept(draft, stored)
        if "amended" not in payload:
            # `amended` is not body data, so "whole, not partial" does not
            # reach it: a PUT that says nothing about it leaves the stored
            # flag alone. Every screen that edits one field of a record (a
            # lien's asset link, a signer block) sends the body back without
            # it, and reading that silence as `false` would quietly un-amend
            # a filed schedule's item.
            draft = replace(draft, amended=stored.amended)
        entity = replace_entity(stored, draft)
        if not entity_store.put(entity):
            # Deleted while this request was in flight. The same 404 a
            # foreign id gets, rather than resurrecting the record.
            raise NotFoundError("record not found")
        _log_saved(case_id, kind, entity.id)
        return models.entity.model_validate(entity_json(entity))

    def delete(case_id: str, entity_id: str, accessor: Writer, deps: Deps) -> None:
        """Remove one record.

        References are NOT cascaded: a claim naming a deleted creditor, a
        codebtor naming a deleted claim, keep their ids. Storage validates
        shape only, and a dangling reference is the completeness gate's to
        flag (9.6) — cascading here would silently destroy typed data because
        of one deletion, which is worse than a reference the UI can show as
        broken.
        """
        _, entity_store, _ = _stores(deps)
        _reachable_case_or_404(deps, accessor, case_id, "case.update")
        if not entity_store.delete(case_id, kind, entity_id):
            raise NotFoundError("record not found")
        logger.info(
            "case entity deleted",
            extra={"case_id": case_id, "collection": kind.collection, "id": entity_id},
        )

    create.__annotations__["body"] = put.__annotations__["body"] = models.draft
    name = kind.collection
    router.add_api_route(
        collection,
        create,
        methods=["POST"],
        status_code=201,
        response_model=models.entity,
        dependencies=capped,
        responses=responses(404, 409),
        name=f"create_{kind.name}",
    )
    router.add_api_route(
        collection,
        list_,
        methods=["GET"],
        response_model=models.listing,
        responses=responses(404),
        name=f"list_{name}",
    )
    router.add_api_route(
        record,
        get,
        methods=["GET"],
        response_model=models.entity,
        responses=responses(404),
        name=f"read_{kind.name}",
    )
    router.add_api_route(
        record,
        put,
        methods=["PUT"],
        response_model=models.entity,
        dependencies=capped,
        responses=responses(404, 409),
        name=f"replace_{kind.name}",
    )
    # 204 rather than the deleted record, as the document delete answers.
    router.add_api_route(
        record,
        delete,
        methods=["DELETE"],
        status_code=204,
        responses=responses(404),
        name=f"delete_{kind.name}",
    )


for _kind in COLLECTIONS.values():
    _register(_kind, collection_models(_kind))
