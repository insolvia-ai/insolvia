"""`/v1/cases/{case_id}/documents` — a case's documents, the upload ticket
and the download URL (issue 8.6). The ticket and the URL are shared: the
portal's upload answers the same `Upload`, the packet download the same
`DownloadUrl`."""

from __future__ import annotations

from insolvia_api.api.schemas.base import WireModel


class Document(WireModel):
    """`insolvia_core.documents.document_json`: staff's view of a document."""

    id: str
    case_id: str
    kind: str
    file_name: str
    content_type: str
    # The client's claim while `pending`, what S3 counted once `stored`.
    byte_size: int
    uploaded_at: str
    status: str
    channel: str
    request_id: str | None


class Upload(WireModel):
    """The presigned PUT: send `headers` exactly, or S3 refuses the
    signature. `Content-Type` and `x-amz-tagging`, as given."""

    url: str
    method: str
    headers: dict[str, str]
    expires_at: str


class DownloadUrl(WireModel):
    """A short-lived GET for one object's bytes."""

    url: str
    method: str
    expires_at: str


class DocumentUploadRequest(WireModel):
    """Typed, not ruled: `parse_document_upload` owns the rules and the
    per-field messages. `provenance` is here only so a sent one reaches the
    parser, which refuses it."""

    kind: str | None = None
    file_name: str | None = None
    content_type: str | None = None
    byte_size: int | None = None
    request_id: str | None = None
    provenance: object | None = None


class DocumentUploadTicket(WireModel):
    document: Document
    upload: Upload


class ConfirmedDocument(WireModel):
    document: Document


class DocumentList(WireModel):
    documents: list[Document]
