"""`/v1/portal/*` — what a CLIENT reads and writes (ADR 0023). A client
reaches cases through their client record (#501): `PortalCases` lists them,
and every case route is under `/v1/portal/cases/{case_id}/`."""

from __future__ import annotations

from typing import Any

from insolvia_api.api.schemas.base import WireModel


class PortalFirm(WireModel):
    name: str


class CasePublicStatus(WireModel):
    """A case's chapter and stage — and nothing else of it."""

    chapter: int
    stage: str


class PortalMe(WireModel):
    subject: str
    # The client record's current name, never the token's.
    display_name: str
    firm: PortalFirm


class PortalCase(WireModel):
    """One of the client's cases: its id, the debtor roles the client
    answers for on it, and its public status."""

    id: str
    roles: list[str]
    status: CasePublicStatus


class PortalCases(WireModel):
    cases: list[PortalCase]


class AnswerInput(WireModel):
    key: str
    label: str
    type: str
    required: bool
    help: str | None = None


class Question(WireModel):
    id: str
    text: str
    repeats: bool
    per_debtor: bool
    inputs: list[AnswerInput]
    help: str | None = None


class PortalSection(WireModel):
    """An enabled section, with the instructions in force and its questions.
    A switched-off section is absent."""

    id: str
    title: str
    instructions: str
    questions: list[Question]


class PortalQuestionnaire(WireModel):
    sections: list[PortalSection]


class Answer(WireModel):
    """A client's own answer: the value THEY gave and where it stands."""

    id: str
    question_id: str
    section_id: str
    filing_role: str
    value: dict[str, Any]
    status: str
    created_at: str
    updated_at: str


class Answers(WireModel):
    answers: list[Answer]


class AnswerSubmission(WireModel):
    """`insolvia_core.questions.parse_answer` owns the rules; `value`'s
    shape is the question's."""

    question_id: str | None = None
    filing_role: str | None = None
    value: Any = None


class AnswerRevision(WireModel):
    value: Any = None
