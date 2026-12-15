"""`/v1/cases/{case_id}/jobs` (ADR 0018): accept a pipeline job, read its
status."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class JobFailure(WireModel):
    category: str
    message: str


class Job(WireModel):
    """`core.jobs.job_json`. `documentId`, `options`, `failure` and `result`
    appear only when set, so "no result yet" differs from an empty one."""

    id: str
    kind: str
    status: str
    created_by: str
    attempts: int
    created_at: str
    updated_at: str
    document_id: str | None = None
    # The packet kinds' output options, canonicalised (schemas/packets.py's
    # OutputOptions); open here because the job record stores it as sent.
    options: dict[str, object] | None = None
    failure: JobFailure | None = None
    # Per kind; the worker's own shape.
    result: dict[str, object] | None = None


class JobAcceptance(WireModel):
    """Typed, not ruled: `core.jobs.parse_job_acceptance` and
    `parse_output_options` own the rules and the per-field messages, so
    `options` is open here."""

    kind: str | None = None
    document_id: str | None = None
    options: dict[str, object] | None = None
