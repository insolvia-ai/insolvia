"""The forms hub: `GET /v1/cases/{caseId}/forms` and
`GET /v1/cases/{caseId}/forms/{form}/preview`."""

from __future__ import annotations

from typing import Literal

from insolvia_api.api.schemas.base import WireModel


class PacketProblem(WireModel):
    """core/packet_assembly.problem_json: optional members absent, never null."""

    source: str
    message: str
    item_id: str | None = None
    field: str | None = None


class OutputOptions(WireModel):
    """core/form_overlay.output_options_json: always the full shape."""

    draft_watermark: bool
    print_date: bool
    signature_pages: Literal["all", "only", "omit"]
    sign_electronically: bool
    amended_only: bool
    forms: list[str] | None = None


class OutputOptionsQuery(WireModel):
    """The preview's query string, as core/form_overlay.parse_output_options_query
    reads it: strings, a boolean "present and not 'false'/'0'". `forms` is
    accepted only to be refused with a 400."""

    draft_watermark: str | None = None
    print_date: str | None = None
    signature_pages: str | None = None
    sign_electronically: str | None = None
    amended_only: str | None = None
    forms: str | None = None


class FormMetric(WireModel):
    kind: Literal["count", "total"]
    value: str


class FormSummary(WireModel):
    series: str
    form: str
    title: str
    official_number: str
    problems: list[PacketProblem]
    # Present even at zero, unlike `metric` (routes/forms_hub.py says why).
    open_task_count: int
    metric: FormMetric | None = None


class CaseForms(WireModel):
    forms: list[FormSummary]


class FormPreview(WireModel):
    """A URL (`problems` empty) or the reasons it could not render (no URL)."""

    problems: list[PacketProblem]
    options: OutputOptions
    url: str | None = None
    method: Literal["GET"] | None = None
    expires_at: str | None = None
