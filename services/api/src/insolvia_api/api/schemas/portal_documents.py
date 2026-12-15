"""`/v1/portal/document-requests` and `/v1/portal/documents` (ADR 0023 PR 5):
what a CLIENT sees of the documents their firm asked for, and the upload
that answers one. No case id, no staff uploads."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel
from insolvia_api.api.schemas.document_requests import Progress
from insolvia_api.api.schemas.documents import Upload


class PortalDocument(WireModel):
    """`insolvia_core.documents.portal_document_json`: a client's own upload."""

    id: str
    request_id: str | None
    file_name: str
    content_type: str
    byte_size: int
    uploaded_at: str
    status: str


class PortalDocumentRequest(WireModel):
    id: str
    title: str
    kind: str
    description: str | None
    status: str
    uploads: list[PortalDocument]


class PortalDocumentRequests(WireModel):
    requests: list[PortalDocumentRequest]
    progress: Progress


class PortalDocumentUploadRequest(WireModel):
    """Typed, not ruled. The kind is the request's, so none is read here;
    `provenance` reaches the parser only to be refused."""

    request_id: str | None = None
    file_name: str | None = None
    content_type: str | None = None
    byte_size: int | None = None
    provenance: object | None = None


class PortalDocumentUploadTicket(WireModel):
    document: PortalDocument
    upload: Upload


class PortalConfirmedDocument(WireModel):
    document: PortalDocument
