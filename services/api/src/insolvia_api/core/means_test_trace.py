"""`GET /v1/cases/<id>/means-test`'s body (issues #349, #365): the whole
means-test trace for one case — § 707(b) on a Chapter 7 case, § 1325(b) on
a Chapter 13 case — assembled from the SAME calls the B122A-1/A-2 and
B122C-1/C-2 projections make, and nothing else.

NO ARITHMETIC HERE. `build_means_test_case` (form_projections/b122a2.py)
derives the engine's inputs from the case records exactly as the packet
does — the CMI over the dated income history, the debt totals from the
claims, the under-18 count from the dependents, the case's chapter —
`resolve_means_test_data` pins the datasets as of the same date the forms
use (`means_test_as_of`), and `run_means_test` computes. This module only
lays the result out for the screen: every figure the endpoint returns is a
figure one of those three produced, with the source string the engine
attached to it, so the screen can never disagree with the form. A Chapter
13 trace adds `chapter13` — the commitment period, whether Form 122C-2 is
required, and the disposable income when it is — and every line names the
form it belongs to (`form`), because B122C-1's and B122C-2's line numbers
overlap.

PROGRESSIVE, LIKE `/summary` AND `/standards`. A case mid-intake has an
incomplete means test the way it has an incomplete schedule: the engine's
refusals (no household entered yet, a county the Local Standards do not
carry, a figure past a statutory cap) become `problems` on a 200, next to
whatever DID compute — the CMI derivation and its window always do.

Unlike `/standards`, a registry `LookupError` is caught here too. There the
as-of date is the case's creation date and a registry that cannot describe
it is the server's problem; here it is the attorney's EXPECTED FILING DATE,
typed on the petition screen, and a planned date before the datasets begin
is an input the screen must explain next to the field, not a 500 on the
whole page. The problem carries the registry's own message, which names
the series and the date it begins.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from .form_projections import CaseFile
from .form_projections.b122a1 import (
    marital_filing_status,
    means_test_as_of,
    means_test_inputs,
)
from .form_projections.b122a2 import build_means_test_case
from .means_test import (
    MeansTestCase,
    MeansTestError,
    MeansTestResult,
    resolve_means_test_data,
    run_means_test,
)


@dataclass(frozen=True)
class MeansTestTrace:
    """One run of the test for the screen: the inputs as the engine read
    them, the outcome when it could be reached, and every reason it could
    not."""

    as_of: date
    as_of_source: str
    release_ids: dict[str, str]
    case: MeansTestCase
    marital_filing_status: str | None
    marital_source: str
    result: MeansTestResult | None
    problems: tuple[str, ...]


def trace_means_test(case_file: CaseFile) -> MeansTestTrace:
    """The trace for one case file — pure, like the projections it calls,
    and never raising: every refusal lands in `problems`."""
    as_of, as_of_source = means_test_as_of(case_file)
    test = build_means_test_case(case_file)
    problems = list(test.cmi.problems)

    status, status_source = marital_filing_status(case_file)
    if status is None:
        problems.append(status_source)

    result: MeansTestResult | None = None
    release_ids: dict[str, str] = {}
    try:
        data = resolve_means_test_data(as_of)
    except LookupError as error:
        problems.append(str(error))
    else:
        release_ids = data.release_ids
        try:
            result = run_means_test(test, data)
        except MeansTestError as error:
            problems.extend(error.problems)

    return MeansTestTrace(
        as_of=as_of,
        as_of_source=as_of_source,
        release_ids=release_ids,
        case=test,
        marital_filing_status=status,
        marital_source=status_source,
        result=result,
        problems=tuple(problems),
    )


__all__ = [
    "MeansTestTrace",
    "means_test_inputs",
    "trace_means_test",
]
