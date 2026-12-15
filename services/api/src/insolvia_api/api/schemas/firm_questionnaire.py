"""`/v1/firm/questionnaire` — which sections a firm's clients see."""

from __future__ import annotations

from pydantic import StrictBool

from insolvia_api.api.schemas.base import WireModel


class QuestionnaireSection(WireModel):
    """Every section, switched off or not, with the firm's instructions
    (null: the default is in force) beside the default."""

    id: str
    title: str
    covers: str
    switchable: bool
    enabled: bool
    instructions: str | None
    default_instructions: str


class Questionnaire(WireModel):
    # True when no config is stored; `updatedAt`/`updatedBy` are null then.
    is_default: bool
    updated_at: str | None
    updated_by: str | None
    sections: list[QuestionnaireSection]


class SectionSetting(WireModel):
    id: str | None = None
    enabled: StrictBool | None = None
    instructions: str | None = None


class QuestionnaireSave(WireModel):
    """The whole config: every catalogue section, once each.
    `insolvia_core.questionnaire.parse_questionnaire_update` owns the rules."""

    sections: list[SectionSetting] | None = None
