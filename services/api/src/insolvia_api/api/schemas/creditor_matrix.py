"""`GET /v1/cases/{caseId}/creditor-matrix` — core/creditor_matrix.matrix_json's
shape: a file (`content`) or the problems, `content` absent when there are
any."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class MatrixProblem(WireModel):
    field: str
    message: str
    creditor_id: str | None = None


class CreditorMatrix(WireModel):
    file_name: str
    creditor_count: int
    duplicates_omitted: int
    problems: list[MatrixProblem]
    content: str | None = None
