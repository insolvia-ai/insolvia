"""The firm and portal response models carry EVERY key core's `*_json`
sends. A model ignores a key it does not declare, so a member core adds and a
model misses would vanish from the wire silently; this fills every field of
the domain record and holds the round trip to equality (ADR 0031)."""

from __future__ import annotations

import dataclasses
import types
import typing
from collections.abc import Mapping

import pytest
from insolvia_api.api.schemas import firm, firm_clients, library_creditors
from insolvia_api.api.schemas import portal_invitations as invitations
from insolvia_core import firm_clients as core_clients
from insolvia_core import firms, portal_access
from insolvia_core import library_creditors as core_creditors


def filled(cls: type) -> object:
    """An instance of the dataclass `cls` with every field populated."""
    hints = typing.get_type_hints(cls)
    return cls(**{f.name: _value(hints[f.name]) for f in dataclasses.fields(cls)})


def _value(hint: object) -> object:
    args = typing.get_args(hint)
    if isinstance(hint, types.UnionType) or typing.get_origin(hint) is typing.Union:
        return _value(next(a for a in args if a is not type(None)))
    origin = typing.get_origin(hint)
    if origin is tuple:
        return (_value(args[0]),)
    if origin in (dict, Mapping):
        return {"cases": "add_edit"}
    if dataclasses.is_dataclass(hint):
        return filled(hint)  # type: ignore[arg-type]
    return {bool: True, int: 7, str: "x"}[hint]  # type: ignore[index]


def _round_trip(model: type, sent: dict[str, object]) -> None:
    wire = model.model_validate(sent).model_dump(
        mode="json", by_alias=True, exclude_unset=True
    )
    assert wire == sent


@pytest.mark.parametrize(
    ("model", "record", "to_json"),
    [
        (firm.FirmUser, firms.FirmUser, firms.firm_user_json),
        (firm.Colleague, firms.FirmUser, firms.firm_user_summary_json),
        (
            library_creditors.LibraryCreditor,
            core_creditors.LibraryCreditor,
            core_creditors.library_creditor_json,
        ),
        (
            invitations.PortalAccess,
            portal_access.PortalAccess,
            portal_access.access_json,
        ),
    ],
)
def test_a_full_record_round_trips(model, record, to_json):
    _round_trip(model, to_json(filled(record)))


def test_a_full_firm_round_trips():
    full = dataclasses.replace(
        filled(firms.Firm), default_court=firms.DefaultCourt("x", "y")
    )
    _round_trip(firm.Firm, firms.firm_summary_json(full))


@pytest.mark.parametrize("retained", [True, False])
def test_a_full_client_round_trips(retained):
    # A prospect carries its stage; a retained client does not.
    client = filled(core_clients.FirmClient)
    if not retained:
        client = dataclasses.replace(client, first_retained_at=None)
    sent = core_clients.firm_client_json(client)
    assert ("prospect_stage" in sent) is not retained
    _round_trip(firm_clients.FirmClient, sent)
