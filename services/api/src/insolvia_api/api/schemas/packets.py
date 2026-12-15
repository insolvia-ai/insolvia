"""`/v1/cases/{case_id}/packets` (issue #96): assembled packets and their
download. `OutputOptions` is also a job's `options` (schemas/jobs.py)."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.forms_hub import OutputOptions


class Packet(WireModel):
    id: str
    case_id: str
    job_id: str
    file_name: str
    content_type: str
    byte_size: int
    sha256: str
    form_revisions: dict[str, str]
    constants_set_id: str
    creditor_count: int
    created_by: str
    created_at: str
    options: OutputOptions


class PacketList(WireModel):
    packets: list[Packet]
