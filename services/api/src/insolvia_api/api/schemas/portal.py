"""`/v1/portal/*` — what a CLIENT reads and writes (ADR 0023). No shape here
names a case: the case is the binding's."""

from __future__ import annotations

from typing import Any

from insolvia_api.api.schemas.base import WireModel


class PortalFirm(WireModel):
    name: str


class CasePublicStatus(WireModel):
    """The bound case's chapter and stage — and nothing else."""

    chapter: int
    stage: str


class PortalMe(WireModel):
    subject: str
    # The name the FIRM gave at invitation, never the token's.
    display_name: str
    roles: list[str]
    firm: PortalFirm
    case: CasePublicStatus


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
