"""Case documents: upload, list, download and delete (issue 8.6).

WHY THE CLIENT PUTS BYTES INTO S3 ITSELF, WHICH LOOKS LIKE A VIOLATION OF
ADR 0001 AND IS NOT.

ADR 0001 says no client ever holds AWS credentials or calls an AWS service
directly, and every read and write of Insolvia data is brokered by this API.
Documents are the one place that reads as though it has been bent, so the
reasoning is here rather than in a commit message.

The first half is that an API-mediated upload is not slower — it is
IMPOSSIBLE. API Gateway caps a request body at 10 MB and Lambda at 6 MB for a
synchronous invocation. A scanned credit report or a year of bank statements
routinely exceeds both. An endpoint that accepted the bytes would work for the
small documents and fail for exactly the documents this feature exists to
carry, and it would fail at the gateway, before any code here could explain
why.

The second half is what a presigned URL actually is, because "the client talks
to S3" describes it badly. It is a CAPABILITY THIS SERVER MINTS. The server
chooses the bucket, the exact object key, the single HTTP verb, the expiry, the
content type, the byte count and the reaper's tag, and signs that combination
with its own credentials — after checking that the caller owns the case. (The
encryption mode is the bucket's decision, not the ticket's — see the header
constants below.) What the client receives is not a credential and not
authority to name anything: it is a ticket to one object, for one verb, for a
few minutes, and it cannot be edited without invalidating the signature.

The thing ADR 0001 refuses is a client holding standing authority over a data
store — a Cognito identity pool, a broad IAM grant, anything the client can
re-aim. This holds none of that. Every property of the request was decided
server-side; the client's only power is to use the ticket or not. The ADR's
own words for the alternative it rejected are "a credential we no longer
control", and this is the opposite: authority that expires on its own, names
one object, and was never delegated in the first place.

What the trade genuinely costs, stated rather than discovered: the bytes leave
the client without passing through code we wrote, so nothing validates the
CONTENT of a document. The declared content type and size are bound into the
signature, so a client cannot upload something larger or of a different
declared type — but a PDF that is really a photograph of a cat is a PDF, and
finding that out belongs to extraction (8.7/8.8), which reads the bytes anyway.

THE UPLOAD IS A TWO-STEP TRANSACTION, AND THE SECOND STEP IS NOT OPTIONAL.
POST creates the row and mints the capability; POST .../complete is where this
server finds out whether the bytes actually landed. Between the two, a
document row means "somebody was told to upload this" and says so —
`status: pending`, with a `byteSize` that is still the client's own claim.

This is not bookkeeping. Every presigned PUT is signed with an
`upload=unconfirmed` tag, and the bucket expires objects still carrying that
tag after a day, which is the only mechanism that can reach the two states
this design otherwise leaves stranded: an object written through a capability
that outlived its row, and the extra versions a replayed PUT parks. That rule
is safe precisely because completion clears the tag — so an object it deletes
is one that never completed. The two halves are one mechanism, and neither is
correct alone.

A client that never calls complete leaves a pending row and an object that is
reaped the next day, which is the truthful outcome: the upload did not finish,
the case says so, and the user can retry. The state that is NOT reachable is
the dangerous one — a document the case presents as filed whose bytes quietly
disappeared.

Pending rows are listed, not hidden. A document whose upload failed is a real
thing the user needs to see and retry, and filtering it out of the listing
would leave them with a file that is neither there nor recoverable.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from insolvia_core.access import Accessor
from insolvia_core.access_log import record_access
from insolvia_core.document_requests import (
    DocumentRequest,
    accepts_uploads,
    satisfy,
)
from insolvia_core.documents import (
    CHANNEL_CLIENT,
    UPLOAD_TAG,
    Document,
    confirm_document,
    create_document,
    document_json,
    expiry_timestamp,
    parse_document_upload,
)
from insolvia_core.errors import (
    ConflictError,
    FieldValidationError,
    NotFoundError,
)
from insolvia_core.firms import ADD_EDIT, DOCUMENTS, VIEW_ONLY
from insolvia_core.ports import (
    AccessLog,
    CaseStore,
    DocumentBlobStore,
    DocumentRequestStore,
    DocumentStore,
)

from insolvia_api.api.auth import permitted
from insolvia_api.api.dependencies import ApiDependencies, Deps
from insolvia_api.api.errors import responses
from insolvia_api.api.routing import WireRoute, max_body
from insolvia_api.api.schemas import documents as wire
from insolvia_api.core.extraction import (
    DOCUMENT_EXTRACTION_KIND,
    EXTRACTABLE_DOCUMENT_KINDS,
)
from insolvia_api.core.jobs import JobFailure, fail, find_active, new_job

logger = logging.getLogger(__name__)

router = APIRouter(route_class=WireRoute, tags=["documents"])

Viewer = Annotated[Accessor, Depends(permitted(DOCUMENTS, VIEW_ONLY))]
Editor = Annotated[Accessor, Depends(permitted(DOCUMENTS, ADD_EDIT))]

# Four short fields, one of them a file name capped at 255 characters. Smaller
# than the case root's 64 KiB because there is nothing here that grows.
MAX_REQUEST_BYTES = 8 * 1024

# MINUTES, NOT HOURS, for both, and the reason is what the URL is: a bearer
# capability carried in a query string. Query strings are copied into browser
# history, shell history, proxy and CDN logs, screenshots and bug reports, and
# nothing about a leaked one looks alarming. The only real control over that is
# how long it stays useful.
#
# Fifteen for an upload because the window has to cover a user picking a file
# and the transfer STARTING — S3 checks the expiry when it receives the
# request, so a large upload that begins in time is not cut off mid-flight.
# Five for a download because the app asks for one at the moment it needs it
# and uses it immediately; there is no user interaction in between.
#
# Neither costs anything to be short. The client is already authenticated to an
# API that will mint another on request, so an expired URL is one round trip,
# not a failure.
UPLOAD_URL_TTL_SECONDS = 15 * 60
DOWNLOAD_URL_TTL_SECONDS = 5 * 60

# The headers the client MUST send with its PUT, because the adapter signs them
# and S3 checks every one. Content-Type comes from the validated record.
#
# `x-amz-tagging` is signed because it is what makes the bytes reapable. The
# capability outlives the record that authorised it, so an object can land
# under a key no row names, and the bucket's `expire-unconfirmed-uploads`
# lifecycle rule finds it by this tag. The VALUE comes from core/documents.py
# rather than being spelled again here — the adapter signs that same constant,
# and a client told to send anything else gets a SignatureDoesNotMatch it
# cannot interpret.
#
# NO `x-amz-server-side-encryption`, and this block used to say the opposite:
# that the bucket refused a PUT without it. The truth is the reverse. A PUT
# that says nothing about encryption lands on the bucket's default — SSE-KMS
# under the case key — and is accepted; a PUT that says `aws:kms` without a
# key id is encrypted under the AWS-managed `aws/s3` key, which the bucket's
# DenyForeignEncryptionKey statement refuses with an explicit deny. Every
# upload the app ever attempted got that deny. The adapter no longer signs
# the header (insolvia_core.adapters.aws.document_blobs owns the probe), and
# S3 refuses a presigned PUT carrying any unsigned `x-amz-*` header — so a
# client that sends it anyway gets AccessDenied, "headers present in the
# request which were not signed", before the bucket policy is consulted.
#
# Content-Length is signed too and is deliberately absent from what we send
# back: every HTTP client sets it from the body it is about to send, and
# browsers refuse to let JavaScript set it at all. It is listed here in words
# so nobody adds it in code.
#
# Both are in the bucket's CORS allowed-headers list. That is not a
# formality: `x-amz-*` headers are not CORS-safelisted, so a browser preflights
# this PUT, and an allowed-header list missing one of them fails the request
# before the signature is ever checked.
TAGGING_HEADER = "x-amz-tagging"


def _stores(
    deps: ApiDependencies,
) -> tuple[CaseStore, DocumentStore, DocumentBlobStore, AccessLog]:
    """The four collaborators, or a loud failure.

    All are Optional on ApiDependencies so the existing public-route tests can
    build one without them. In a deployed environment they are always present:
    entrypoints/api_lambda.py refuses to boot without CASE_DOCUMENT_BUCKET.
    Reaching this branch is a composition bug, so it raises rather than
    degrading — a document endpoint that quietly stopped recording access would
    be worse than one that stopped working.
    """
    if (
        deps.case_store is None
        or deps.document_store is None
        or deps.document_blobs is None
        or deps.access_log is None
    ):
        raise RuntimeError("the document stores and access log are not composed")
    return deps.case_store, deps.document_store, deps.document_blobs, deps.access_log


def _reachable_case_or_404(
    deps: ApiDependencies, accessor: Accessor, case_id: str, action: str
) -> None:
    """Resolve the case first, and record the attempt either way.

    EVERY document route goes through here, because this is the only
    authorisation check there is: `DocumentStore` takes no accessor and
    enforces nothing (see its Protocol for why one authorisation path beats
    two). A document route that skipped this would hand another firm's client's
    tax return to whoever asked.

    IT TAKES AN ACCESSOR, NOT A SUBJECT, and the rename from
    `_owned_case_or_404` is the point rather than tidying. "Owned" described a
    model where a case belonged to one Cognito subject; it now belongs to a
    FIRM, and reaching it means being in that firm AND (an admin, or
    `access_all_cases`, or linked to this matter). `CaseStore.get` applies the
    whole rule — core/access.may_see_case — so the change here is one argument
    and nothing else, which is exactly what it should have been.

    What that buys the documents feature: a colleague at the same firm can now
    open the bank statements on a matter they are on. Under the old model they
    got a 404 on their own firm's file.

    One access-log row per request, recorded here rather than after the
    document resolves, and "allowed" therefore means the caller reached the
    CASE. That is the right subject: the table is keyed by case, and the
    probing this log exists to make visible is somebody walking ids across
    cases — which lands here as `denied`. Someone guessing document ids inside
    a case they can already reach is guessing at their own firm's data.
    """
    case_store, _, _, access_log = _stores(deps)
    case = case_store.get(case_id, accessor=accessor)
    access_log.record(
        record_access(
            case_id=case_id,
            principal=accessor.subject,
            action=action,
            outcome="allowed" if case is not None else "denied",
        )
    )
    if case is None:
        # Identical to a case that does not exist — core/errors.py explains why
        # distinguishing them turns this into an id oracle.
        raise NotFoundError("case not found")


def _document_or_404(deps: ApiDependencies, case_id: str, document_id: str) -> Document:
    """One document of an already-authorised case.

    The case id is half the store's key, so a document id belonging to another
    case does not resolve here and answers the same 404 as one that never
    existed. That is the second half of the id-oracle argument: without it, a
    document id leaked from one firm's case would confirm itself against
    another firm's.
    """
    _, document_store, _, _ = _stores(deps)
    document = document_store.get(case_id, document_id)
    if document is None:
        raise NotFoundError("document not found")
    return document


@router.post(
    "/v1/cases/{case_id}/documents",
    status_code=201,
    dependencies=[Depends(max_body(MAX_REQUEST_BYTES))],
    responses=responses(404),
)
def create_document_route(
    case_id: str, body: wire.DocumentUploadRequest, accessor: Editor, deps: Deps
) -> wire.DocumentUploadTicket:
    """Record a document and hand back a capability to upload its bytes.

    Returns the record — `status: pending`, because nothing has landed yet —
    and an `upload` block: the URL, the verb, the headers the signature
    demands, and when it stops working. The client PUTs, then calls
    POST .../complete, which is what turns the row `stored` and stops the
    bucket reaping the object a day later.
    """
    _, document_store, _, _ = _stores(deps)

    # Body BEFORE ownership, which looks backwards and is deliberate. The body
    # check is about the caller's own request and reveals nothing about the
    # case — a 400 says "your JSON is wrong", not "that case exists". Doing it
    # first keeps the access log honest: an entry there means the case was
    # actually reached, not that someone sent a malformed request at it.
    sent = body.model_dump(by_alias=True, exclude_unset=True)
    draft = parse_document_upload(sent)
    request_id = _parse_request_id(sent)
    _reachable_case_or_404(deps, accessor, case_id, "document.create")
    if request_id is not None:
        open_request_or_400(deps, case_id, request_id)

    document = create_document(
        draft, case_id=case_id, uploaded_by=accessor.subject, request_id=request_id
    )

    # The ROW FIRST, then the capability, and the order matters. If the mint
    # fails after the row is written, the case shows a document whose bytes
    # never arrived — visible, and the client can simply upload again. The
    # reverse would hand out a write capability for an object nothing records,
    # and with no ListBucket on this service's role, nothing would ever find
    # it again. The bucket's own comments take the same position: the case
    # store is the record of what should be there.
    document_store.create(document)
    upload = upload_block(deps, document)

    # GLBA: ids and the declared kind. NEVER the file name — a client's own
    # file names are routinely "jane-smith-2023-tax-return.pdf", which is both
    # the person and their affairs in one string, and log lines are the one
    # place that data would sit unencrypted and long-lived.
    logger.info(
        "document created",
        extra={"case_id": case_id, "document_id": document.id, "kind": document.kind},
    )
    return wire.DocumentUploadTicket(
        document=wire.Document.model_validate(document_json(document)), upload=upload
    )


def upload_block(deps: ApiDependencies, document: Document) -> wire.Upload:
    """Mint the PUT capability for a just-written row, and describe it: the
    URL, the verb, the headers the signature demands, and when it stops
    working. Shared with the portal's upload route, so a client's upload is
    the same capability — same bucket, same key scheme, same signed tag, and
    no encryption header (the bucket's default is the case key) — as a
    staff one."""
    _, _, blobs, _ = _stores(deps)
    return wire.Upload(
        url=blobs.upload_url(
            document.storage_ref,
            content_type=document.content_type,
            byte_size=document.byte_size,
            expires_in=UPLOAD_URL_TTL_SECONDS,
        ),
        method="PUT",
        headers={
            "Content-Type": document.content_type,
            TAGGING_HEADER: UPLOAD_TAG,
        },
        expires_at=expiry_timestamp(UPLOAD_URL_TTL_SECONDS),
    )


@router.post(
    "/v1/cases/{case_id}/documents/{document_id}/complete",
    responses=responses(404, 409),
)
def complete_document_route(
    case_id: str, document_id: str, accessor: Editor, deps: Deps
) -> wire.ConfirmedDocument:
    """The client says the PUT finished; the server checks and records it.

    THIS IS WHAT MAKES THE BUCKET'S REAPER SAFE, and it is worth being blunt
    about the coupling. Every presigned PUT is signed with
    `upload=unconfirmed`, and the bucket expires objects still carrying that
    tag after a day. That rule is correct only because the sole way to leave
    the tag in place is an upload that never reached here — so an object it
    deletes genuinely is an orphan. Delete this route and the rule starts
    deleting real documents twenty-four hours after they arrive.

    Three things happen, in an order chosen so no failure leaves a lie:

      1. HeadObject. If the object is not there the client is claiming an
         upload that did not land, and nothing else happens.
      2. Clear the tag. The object leaves the reaper's filter.
      3. Write the row back as `stored`, with the size and etag S3 reported.

    Tag before row, for the same reason the create path writes the row before
    minting the capability: whichever half fails, the survivable state is the
    one that is visible. A cleared tag with a pending row is a document the
    user can see, still marked unfinished, that a retry fixes — and the object
    simply outlives the day it would otherwise have been reaped. The reverse —
    a `stored` row over an object still counting down to deletion — would look
    finished, right up until the bytes vanished.

    Idempotent throughout. A client that retries because it lost the response
    re-reads the same object, clears tags that are already clear, and writes
    the same row.
    """
    _, document_store, blobs, _ = _stores(deps)

    # `document.create` rather than a fifth verb, and the access log's own
    # coarseness note is the argument: this is the second half of one
    # authorised transfer, not a separate disclosure. A `document.complete`
    # row would make every upload appear twice in the table whose value is
    # that one row means one thing happened.
    _reachable_case_or_404(deps, accessor, case_id, "document.create")
    document = _document_or_404(deps, case_id, document_id)

    stored = blobs.stat(document.storage_ref)
    if stored is None:
        # 409 AND NOT 404. By this line the caller owns the case and the row
        # resolved, so there is no id to hide and nothing left for a 404 to
        # protect — see core/errors.py, where 404 is specifically the
        # anti-oracle answer. What failed is a precondition on the record's
        # state, and the honest client's next move is to upload again, not to
        # forget a document its own listing still shows.
        raise ConflictError(
            "the object for this document is not in the bucket; "
            "the upload did not complete"
        )

    blobs.clear_upload_tag(document.storage_ref)
    confirmed = confirm_document(document, stored)
    if document_store.update(confirmed) is None:
        # Deleted while this request was in flight. The same 404 a foreign
        # document id gets, rather than resurrecting the row.
        raise NotFoundError("document not found")

    logger.info(
        "document completed",
        extra={
            "case_id": case_id,
            "document_id": document_id,
            "byte_size": confirmed.byte_size,
        },
    )
    satisfy_request(deps, confirmed)
    _trigger_extraction(deps, confirmed, accepted_by=accessor.subject)
    return wire.ConfirmedDocument(
        document=wire.Document.model_validate(document_json(confirmed))
    )


# ── Document requests (ADR 0023 PR 5 / #364) ────────────────────────
#
# An upload may name one of its case's document requests, and completing it
# is what marks that request received. The staff route above and the
# portal's (`routes/portal_documents.py`) share these two helpers, so "a
# completed upload satisfies its request" has one implementation for both
# principal classes. Neither takes an accessor: each caller has already
# established the case — a staff route through `CaseStore.get`, the portal
# through the client's binding.


def _request_store(deps: ApiDependencies) -> DocumentRequestStore:
    store = deps.document_request_store
    if store is None:
        raise RuntimeError("the document request store is not composed")
    return store


def _parse_request_id(body: dict[str, object]) -> str | None:
    value = body.get("requestId")
    if value is None:
        return None
    if not isinstance(value, str) or not value:
        raise FieldValidationError({"requestId": "Must be a document request id."})
    return value


def open_request_or_400(
    deps: ApiDependencies, case_id: str, request_id: str
) -> DocumentRequest:
    """The case's request `request_id`, if it still takes uploads.

    A 400 on the `requestId` field rather than a 404: the case is already
    reached, so there is no id to hide, and the caller's mistake is a body
    field. A request of ANOTHER case does not resolve here (the case id is
    half the key) and reads exactly like one that never existed."""
    request = _request_store(deps).get(case_id, request_id)
    if request is None:
        raise FieldValidationError({"requestId": "No such document request."})
    if not accepts_uploads(request):
        raise FieldValidationError({"requestId": "This document is no longer needed."})
    return request


def satisfy_request(deps: ApiDependencies, document: Document) -> None:
    """A completed upload marks its request received. Not best-effort, unlike
    extraction: the request's status IS the point of a client's upload, and
    a failure here fails the complete call, which the caller retries — the
    whole route is idempotent, and so is `satisfy`. A request deleted since
    the upload began is simply gone; the document stays on the case."""
    if document.request_id is None:
        return
    store = _request_store(deps)
    request = store.get(document.case_id, document.request_id)
    if request is None:
        return
    satisfied = satisfy(request, document.id)
    if satisfied is not request:
        store.update(satisfied)
        logger.info(
            "document request satisfied",
            extra={"case_id": document.case_id, "request_id": request.id},
        )


def _trigger_extraction(
    deps: ApiDependencies, document: Document, *, accepted_by: str
) -> None:
    """A confirmed upload of an extractable kind starts extraction on its own
    (issue 8.7: "a document upload triggers … extraction of a document").

    BEST-EFFORT, deliberately: the upload has already succeeded, and failing
    the confirm because the pipeline hiccuped would tell the user their
    document did not arrive — a lie. Whatever goes wrong here is logged and
    swallowed; the preparer can always request extraction explicitly through
    the jobs endpoint, which is also the retry path. A deployment without
    the pipeline (no queue composed) simply skips the trigger. The same
    one-active-job-per-(case, kind, document) idempotency rule the accept
    endpoint applies holds here, so a re-confirmed upload does not queue a
    second run.

    A CLIENT'S UPLOAD IS NEVER AUTO-EXTRACTED (ADR 0023 decision 6): until
    ADR 0019's zero-data-retention launch-checklist item closes, sending a
    debtor's own upload to the model is an act for someone holding the
    engagement letter, so a firm user requests it explicitly through the
    jobs endpoint. The portal's complete route calls this function too, and
    this is the line that makes that a no-op.
    """
    if document.channel == CHANNEL_CLIENT:
        return
    if document.kind not in EXTRACTABLE_DOCUMENT_KINDS:
        return
    if deps.job_store is None or deps.job_queue is None:
        return
    try:
        active = find_active(
            deps.job_store.list_for_case(document.case_id),
            DOCUMENT_EXTRACTION_KIND,
            document_id=document.id,
        )
        if active is not None:
            return
        job = new_job(
            DOCUMENT_EXTRACTION_KIND,
            case_id=document.case_id,
            created_by=accepted_by,
            document_id=document.id,
        )
        deps.job_store.create(job)
        try:
            deps.job_queue.enqueue(job)
        except Exception:
            # The jobs route's own rule: a row nothing will deliver must not
            # stay `queued`, or the idempotency check blocks every later
            # accept of this document. Mark it failed (best-effort) so a
            # manual request starts clean.
            deps.job_store.update(
                fail(
                    job,
                    JobFailure(
                        category="enqueue_failed",
                        message="The job could not be handed to the pipeline.",
                    ),
                ),
                expected_status="queued",
            )
            raise
    except Exception:
        logger.exception(
            "extraction auto-trigger failed; the upload itself succeeded",
            extra={"case_id": document.case_id, "document_id": document.id},
        )
        return
    logger.info(
        "extraction triggered by upload",
        extra={
            "case_id": document.case_id,
            "document_id": document.id,
            "job_id": job.id,
        },
    )


@router.get("/v1/cases/{case_id}/documents", responses=responses(404))
def list_documents_route(
    case_id: str, accessor: Viewer, deps: Deps
) -> wire.DocumentList:
    """Every document of one case, newest first.

    Not paginated, unlike GET /v1/cases: the answer is bounded by one case's
    paperwork rather than by an account's whole history, and the store promises
    all of them.

    ALL OF THEM INCLUDES PENDING ONES. A row whose upload never completed is
    not noise to be filtered out here — it is the case's own record of a file
    the user tried to add, and `status` is what lets the UI show it as "upload
    didn't finish" with a retry rather than silently losing it. Hiding it would
    leave the user with a document they cannot see, cannot open and cannot
    delete.
    """
    _, document_store, _, _ = _stores(deps)

    _reachable_case_or_404(deps, accessor, case_id, "document.read")
    documents = document_store.list_for_case(case_id)
    return wire.DocumentList(
        documents=[wire.Document.model_validate(document_json(d)) for d in documents]
    )


@router.get("/v1/cases/{case_id}/documents/{document_id}/url", responses=responses(404))
def document_url_route(
    case_id: str, document_id: str, accessor: Viewer, deps: Deps
) -> wire.DownloadUrl:
    """A short-lived URL that serves one document's bytes.

    A separate endpoint rather than a field on the list, and that is the whole
    point of the split: listing a case's documents is a cheap, frequent
    operation, and minting a download capability for every row of it would hand
    out a dozen live tickets to satisfy a caller who wanted a file name. This
    way one access-log row means one document was actually fetched.
    """
    _, _, blobs, _ = _stores(deps)

    _reachable_case_or_404(deps, accessor, case_id, "document.download")
    document = _document_or_404(deps, case_id, document_id)

    return wire.DownloadUrl(
        url=blobs.download_url(
            document.storage_ref, expires_in=DOWNLOAD_URL_TTL_SECONDS
        ),
        method="GET",
        expires_at=expiry_timestamp(DOWNLOAD_URL_TTL_SECONDS),
    )


@router.delete(
    "/v1/cases/{case_id}/documents/{document_id}",
    status_code=204,
    # No body, so no Content-Type: not JSON's, and not a default text/html.
    response_class=Response,
    responses=responses(404),
)
def delete_document_route(
    case_id: str, document_id: str, accessor: Editor, deps: Deps
) -> None:
    """Remove a document from a case, and make its bytes unreachable.

    NOT "delete the bytes", which is what this said and is not what happens.
    The bucket is versioned, so the object delete writes a DELETE MARKER: the
    document stops resolving — every path into it goes through the row that is
    now gone, and a presigned GET for the key returns 404 — while the bytes
    remain as a noncurrent version. adapters/aws/document_blobs.py says the
    same thing from the other side, and it is deliberate: versioning is the
    bucket's answer to a delete that should not have happened, which is why
    this service needs no soft-delete of its own.

    The bytes do go, 30 days later, when the bucket's
    `expire-noncurrent-versions` lifecycle rule reaps the version. That is the
    honest answer to "is it deleted", and it is the one a client asking under a
    retention or erasure obligation needs — an endpoint that claimed immediate
    destruction would be the wrong answer to that question by a month.
    """
    _, document_store, blobs, _ = _stores(deps)

    _reachable_case_or_404(deps, accessor, case_id, "document.delete")
    document = _document_or_404(deps, case_id, document_id)

    # THE ROW FIRST, THEN THE OBJECT, and this is the same ordering argument as
    # the create path read backwards. Whichever half fails, one of two states
    # is left behind: an object with no row, or a row with no object. The
    # bucket is built for the first — no ListBucket, because "an object that
    # exists without a row" is a state its own comments expect and tolerate —
    # while the second is a document the case still lists and nobody can ever
    # open.
    #
    # The conditional delete is what makes it safe under a double click: two
    # concurrent deletes cannot both remove the row, so only one goes on to
    # delete the object.
    if not document_store.delete(case_id, document_id):
        raise NotFoundError("document not found")
    blobs.delete(document.storage_ref)

    logger.info(
        "document deleted", extra={"case_id": case_id, "document_id": document_id}
    )
    # 204 rather than the deleted record: the client asked for it to be gone,
    # and echoing it back invites treating the response as the document.
