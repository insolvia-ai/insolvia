"""The generic case collections' shapes (issue #249), and the one way a core
body dataclass becomes a wire model.

THE BODY MODELS ARE DERIVED, NOT WRITTEN OUT. Twenty-two collections carry
some 300 fields between them, and each body is already a typed dataclass in
`insolvia_core` — the case data itself, which ADR 0031 leaves there. A second
hand-kept copy of every field here would be exactly the drift the ADR exists
to remove, so `record_model` reads the dataclass and builds the model: a
field added in core reaches the spec in the same PR.

Every derived field is `T | None = None`, because the wire is PRUNED
(`insolvia_core.fields.prune`): an absent value is left out, never sent as
null, and a model field left unset is left out too (`schemas/base.py`).

`Record` models are OPEN (`extra="allow"`): a key the model does not name is
carried through as sent — to core's parser on the way in, to the client on
the way out — so a model can document a body and never drop one byte of it.
And STRICT: nothing is coerced, so `"7"` reaches no integer field and `1`
no boolean; core's parsers, which refuse both, stay the rule.

Snake_case on the wire, as core stores and sends these records.
"""

from __future__ import annotations

import dataclasses
import operator
import typing
from collections.abc import Mapping
from functools import cache, reduce
from types import NoneType, UnionType
from typing import Any, TypeVar, Union

from insolvia_core.case_collections import COLLECTIONS
from insolvia_core.case_entities import EntityKind
from insolvia_core.fields import Address as CoreAddress
from insolvia_core.fields import PersonName as CorePersonName
from insolvia_core.provenance import ProvenanceEntry as CoreProvenanceEntry
from pydantic import BaseModel, ConfigDict, create_model

from insolvia_api.api.schemas.firm import Address


class Record(BaseModel):
    model_config = ConfigDict(extra="allow", strict=True, frozen=True)


class ProvenanceEntry(Record):
    """Where one field's value came from (docs/reference/case-data-model.md).
    Absent members are left out (`provenance_json`)."""

    source: str
    confirmed_by: str | None = None
    confirmed_at: str | None = None
    document_id: str | None = None
    locator: dict[str, object] | None = None
    extraction_id: str | None = None
    # A JSON `1` stays `1`: a `float` field would send it back as `1.0`.
    confidence: int | float | None = None
    library_creditor_id: str | None = None
    client_id: str | None = None
    copied_from_case_id: str | None = None


class PersonName(Record):
    """Four discrete parts, never one string (`insolvia_core.fields`)."""

    given: str | None = None
    middle: str | None = None
    surname: str | None = None
    suffix: str | None = None


M = TypeVar("M", bound=BaseModel)


def matching(cls: type, model: type[M]) -> type[M]:
    """A hand-written model standing in for a core dataclass — checked at
    import to name the same fields, so the two cannot drift apart unnoticed."""
    names = {f.name for f in dataclasses.fields(cls)}
    if names != set(model.model_fields):
        raise TypeError(f"{model.__name__} does not match {cls.__name__}: {names}")
    return model


_WRITTEN: Mapping[type, type[BaseModel]] = {
    CoreAddress: matching(CoreAddress, Address),
    CorePersonName: matching(CorePersonName, PersonName),
    CoreProvenanceEntry: matching(CoreProvenanceEntry, ProvenanceEntry),
}


def wire_type(annotation: Any) -> Any:
    """The wire type for one core annotation: dataclasses become models,
    tuples lists, mappings dicts; everything else is already JSON."""
    if isinstance(annotation, type) and annotation in _WRITTEN:
        return _WRITTEN[annotation]
    if isinstance(annotation, type) and dataclasses.is_dataclass(annotation):
        return record_model(annotation)
    if annotation is float:
        return int | float
    origin, args = typing.get_origin(annotation), typing.get_args(annotation)
    if origin in (Union, UnionType):
        return reduce(operator.or_, (wire_type(a) for a in args))
    if origin is tuple:
        return list[wire_type(args[0])]  # type: ignore[misc]
    if origin in (dict, Mapping):
        return dict[str, wire_type(args[1])]  # type: ignore[misc]
    return annotation


def body_fields(cls: type, *, exclude: frozenset[str] = frozenset()) -> dict[str, Any]:
    """`create_model` field definitions for a dataclass's fields, every one
    optional and left out when absent (the wire is pruned)."""
    hints = typing.get_type_hints(cls)
    return {
        f.name: (wire_type(hints[f.name]) | NoneType, None)
        for f in dataclasses.fields(cls)
        if f.name not in exclude
    }


@cache
def record_model(cls: type) -> type[Record]:
    """The wire model of a nested core dataclass (an alias, a SOFA party…),
    named after it."""
    return create_model(
        cls.__name__, __base__=Record, __module__=__name__, **body_fields(cls)
    )


class Entity(Record):
    """One stored record of a collection (`entity_json`): its identity, its
    provenance and `amended` — always present — and its body's fields
    beside them, absent ones left out."""

    id: str
    case_id: str
    created_at: str
    updated_at: str
    provenance: dict[str, ProvenanceEntry]
    amended: bool


class EntityDraft(Record):
    """A record's body as a client writes it. Typed, not ruled:
    `insolvia_core.case_entities.parse_entity` owns the rules and the
    per-field messages."""

    provenance: dict[str, ProvenanceEntry] | None = None
    # Only meaningful once the case is filed; a PUT that leaves it out keeps
    # the stored flag (api/routes/case_entities.py).
    amended: bool | None = None


@dataclasses.dataclass(frozen=True)
class CollectionModels:
    entity: type[Entity]
    draft: type[EntityDraft]
    listing: type[Record]


def _pascal(snake: str) -> str:
    return "".join(part.capitalize() for part in snake.split("_"))


@cache
def collection_models(kind: EntityKind[Any]) -> CollectionModels:
    """The three models one collection's routes speak: `Creditor`,
    `CreditorDraft`, and `Creditors` (`{"creditors": [...]}`)."""
    body = typing.get_type_hints(kind.parse_body)["return"]
    fields = body_fields(body)
    clash = set(fields) & (set(Entity.model_fields) | set(EntityDraft.model_fields))
    if clash:
        raise TypeError(f"{body.__name__} reuses an envelope name: {clash}")
    name = _pascal(kind.name)
    entity = create_model(name, __base__=Entity, __module__=__name__, **fields)
    listed: dict[str, Any] = {kind.collection: (list[entity], ...)}  # type: ignore[valid-type]
    return CollectionModels(
        entity=entity,
        draft=create_model(
            f"{name}Draft", __base__=EntityDraft, __module__=__name__, **fields
        ),
        listing=create_model(
            _pascal(kind.collection),
            __base__=Record,
            __module__=__name__,
            **listed,
        ),
    )


# Built at import, so a dataclass the derivation cannot express fails the
# service's start and its tests rather than one request.
for _kind in COLLECTIONS.values():
    collection_models(_kind)
