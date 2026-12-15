from __future__ import annotations

import logging

from fastapi import APIRouter, Depends

from insolvia_api.api.dependencies import Deps
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas.waitlist import WaitlistReceipt, WaitlistSubmission
from insolvia_api.core.waitlist import create_waitlist_record, parse_waitlist_submission

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["waitlist"])


@router.post(
    "/v1/waitlist",
    status_code=201,
    # Generous for a six-field form; rejects junk uploads.
    dependencies=[Depends(max_body(64 * 1024))],
)
def submit_waitlist(body: WaitlistSubmission, deps: Deps) -> WaitlistReceipt:
    """Accept a marketing-site waitlist submission.

    Deliberately UNAUTHENTICATED — this is the public waitlist endpoint the
    marketing SSR Lambda calls server-to-server (docs/adr/0001). Abuse
    control is API Gateway throttling (the infra PR) plus the marketing
    form's honeypot; the honeypot is checked in the marketing action and
    never reaches this API, so there is no such field here.
    """
    submission = parse_waitlist_submission(
        body.model_dump(by_alias=True, exclude_unset=True)
    )
    record = create_waitlist_record(submission)
    deps.waitlist_store.add(record)

    # GLBA: only the server-generated id — never a submitted field value.
    logger.info("waitlist submission stored", extra={"waitlist_id": record.id})
    return WaitlistReceipt(id=record.id, submitted_at=record.submitted_at)
