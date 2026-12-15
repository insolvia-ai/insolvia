"""`GET /v1/courts` — the court registry, read-only (issue #360 / 14.8).

The districts and divisions a case may name, from the `courts/us-bankruptcy`
series in `insolvia_core.courts` (ADR 0014, specified by ADR 0024). This is
what the case-create form's court and division pickers read, and what a
client uses to turn a case's `court`/`division` codes back into names.

AUTHENTICATED BUT UNGATED BY FEATURE. Every signed-in member of a firm may
read it — a paralegal opening a case needs the list exactly as an
administrator does — so it takes `Member` (a caller in no firm is 403, like
everywhere) and no `permitted`. The data is public (it is the courts' own
published facts) and grants nothing.

THE LISTING IS THE CURRENT RELEASE, resolved as of today: a floating case
picks from the courts in force now. The pinned read a filed case wants
belongs to packet assembly, with every other series it pins.

The shape is deliberately the client's, not the record's whole: identity,
divisions with their counties and office codes, and the Case Upload status
(so a screen can say "not yet proven for this court"). The PDF, matrix and
opening rules are served to the packet, not to a picker — a later PR's
filing checklist reads them from the record directly.
"""

from __future__ import annotations

from fastapi import APIRouter
from insolvia_core import courts

from insolvia_api.api.auth import Member
from insolvia_api.api.routing import WireRoute
from insolvia_api.api.schemas import courts as wire

router = APIRouter(route_class=WireRoute, tags=["courts"])


def _division(division: courts.Division) -> wire.Division:
    courthouse = division.courthouse.value
    return wire.Division(
        code=division.code,
        name=division.name,
        office_code=division.office_code.value,
        office_code_verified=division.office_code.verified,
        courthouse=(
            wire.Courthouse(
                name=courthouse.name,
                line1=courthouse.line1,
                line2=courthouse.line2,
                city=courthouse.city,
                state=courthouse.state,
                postal_code=courthouse.postal_code,
            )
            if courthouse is not None
            else None
        ),
        counties=[
            wire.County(name=county.name, fips=county.fips)
            for county in division.counties
        ],
    )


def _district(district: courts.CourtDistrict) -> wire.District:
    verified_at = district.case_upload.verified_at
    return wire.District(
        code=district.code,
        court_id=district.court_id,
        name=district.name,
        state=district.state,
        circuit=district.circuit,
        website=district.website,
        divisions=[_division(d) for d in district.divisions],
        case_upload=wire.CaseUpload(
            status=district.case_upload.status,
            verified_at=verified_at.isoformat() if verified_at is not None else None,
        ),
    )


@router.get("/v1/courts")
def list_courts(accessor: Member) -> wire.CourtsRelease:
    release = courts.current()
    return wire.CourtsRelease(
        release_id=release.release_id,
        effective_date=release.effective_date.isoformat(),
        districts=[_district(d) for d in release.districts],
    )
