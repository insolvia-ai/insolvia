from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated, cast

from fastapi import Depends, Request
from flask import current_app
from insolvia_core.ports import (
    AccessLog,
    CandidateStore,
    CaseEntityStore,
    CaseStore,
    ClientBindingStore,
    DebtorStore,
    DocumentBlobStore,
    DocumentRequestStore,
    DocumentStore,
    FilingAuthorizationStore,
    FilingCredentialSealer,
    FilingCredentialStore,
    FilingStore,
    FirmStore,
    JwksProvider,
    TaskStore,
    TaxIdCipher,
    TaxIdStore,
    UserDirectory,
)

from insolvia_api.core.config import AppConfig
from insolvia_api.core.ports import (
    CalendarTokenStore,
    EventStore,
    FilingApprovalStore,
    FilingQueue,
    JobQueue,
    JobStore,
    Mailer,
    PacketStore,
    WaitlistStore,
)


@dataclass(frozen=True)
class ApiDependencies:
    """Everything the API layer needs, composed by an entrypoint.

    Each core port gets a field: the Lambda entrypoint supplies the AWS
    implementation, and the development server and tests supply the
    in-memory one — mirroring mailer's ApiDependencies.
    """

    config: AppConfig
    waitlist_store: WaitlistStore
    mailer: Mailer
    # Optional for the same reason jwks_provider is: the existing public-route
    # tests build an ApiDependencies without them. The case routes are
    # unreachable without both — api/routes/cases.py answers 503 rather than
    # pretending, and the Lambda entrypoint refuses to boot without them.
    case_store: CaseStore | None = None
    access_log: AccessLog | None = None
    # The tenancy layer. Optional for the same reason as the pair above — the
    # existing public-route tests build an ApiDependencies without one — but it
    # is the field with the shortest fuse: once accessor resolution lands,
    # absent means no authenticated request can establish which firm the caller
    # belongs to, and every case route answers 403 rather than degrading.
    firm_store: FirmStore | None = None
    # The identity provider, needed by exactly one endpoint: adding a colleague
    # has to mint their Cognito account first. Separate from firm_store so the
    # READ routes work without it — a deployment missing the pool id should
    # fail on that one endpoint rather than take the staff list down too.
    user_directory: UserDirectory | None = None
    # Two ports rather than one, because they are two pieces of infrastructure
    # with two IAM grants and two failure modes: the row lives in the case
    # table, the bytes live in the bucket. Folding them together would put a
    # database and an S3 client in one adapter and force the in-memory
    # store to fake presigning as well as storage. Optional for the same reason
    # as the pair above — api/routes/documents.py raises rather than degrading,
    # and the Lambda entrypoint refuses to boot without the bucket.
    document_store: DocumentStore | None = None
    document_blobs: DocumentBlobStore | None = None
    # Shares the case table rather than taking one of its own — a debtor
    # lives in its case's partition (SK=DEBTOR#<role>), so there is no
    # second table, no new environment variable, and nothing to provision.
    debtor_store: DebtorStore | None = None
    # The debtor's tax identifier (issue 13.12 / #382): the sealed items
    # share the case table (same partition as the debtor — "nothing to
    # provision" again), and the cipher wraps their data keys under the
    # case KEY, whose alias is derived from that same table name
    # (adapters/aws/tax_id_cipher.case_key_alias), so neither needs a
    # configuration value of its own. Two ports rather than one because
    # they are two pieces of infrastructure with two IAM grants: a row in
    # Postgres, and GenerateDataKey/Decrypt on KMS.
    tax_id_store: TaxIdStore | None = None
    tax_id_cipher: TaxIdCipher | None = None
    # The generic case collections (issue #249) — same table, same partition,
    # same "nothing to provision" argument as the debtor store above.
    case_entity_store: CaseEntityStore | None = None
    # The pipeline pair (ADR 0018). The STORE shares the case table — same
    # "nothing to provision" argument as the two above. The QUEUE is the one
    # dependency here where None is a legitimate DEPLOYED state, not only a
    # test convenience: the api image can roll out ahead of the infra that
    # creates the queue and publishes /insolvia/<env>/api/job-queue-url, and
    # in that window the accept endpoint answers 503 (api/routes/jobs.py)
    # while status reads keep working. It must never silently fall back to
    # the in-memory queue in a Lambda — that accepts work nothing will ever
    # run.
    job_store: JobStore | None = None
    job_queue: JobQueue | None = None
    # Assembled packets (issue #96): the records share the case table (the
    # "nothing to provision" argument again); the bytes share the document
    # bucket, reached through document_blobs above. The API only reads this
    # store — the pipeline worker is the writer.
    packet_store: PacketStore | None = None
    # The review queue (8.9): candidate rows are child items of the case
    # partition (the "nothing to provision" argument once more), written by
    # the extraction worker and the MCP service, read and resolved by the
    # extraction-review routes.
    candidate_store: CandidateStore | None = None
    # Events and the calendar (issue 14.6 / #358): both rows live in the case
    # table — the "nothing to provision" argument yet again — and the token
    # store is separate from the event store only because it is a different
    # secret with a different lifetime, not a different table.
    event_store: EventStore | None = None
    calendar_token_store: CalendarTokenStore | None = None
    # Case tasks (issue #356 / 14.4): the same "nothing to provision"
    # argument again — task rows are child items of the case partition.
    task_store: TaskStore | None = None
    # A case's document requests (ADR 0023 PR 5 / #364): child items of the
    # case partition once more — nothing to provision.
    document_request_store: DocumentRequestStore | None = None
    # The client portal's bindings (ADR 0023): which case a portal subject
    # may reach. Spans the firm table and the case table — both already
    # configured — so, like the stores above, nothing new to provision.
    # Optional for the same test-convenience reason; the portal and
    # invitation routes raise rather than degrade when it is absent.
    client_binding_store: ClientBindingStore | None = None
    # The filing-credential vault (ADR 0024, guardrail 3): its own table
    # and its own key, both named from the case table's name
    # (adapters/aws/filing_credentials) so, once again, nothing new to
    # configure. A SEALER AND NO OPENER, on purpose: the API enrols and
    # can never open what it stored — there is deliberately no field
    # here a route could reach an opener through, and the key policy
    # refuses this service's role Decrypt besides. The opener belongs to
    # services/filing (ADR 0024 PR 7).
    filing_credential_store: FilingCredentialStore | None = None
    filing_credential_sealer: FilingCredentialSealer | None = None
    # The attorney's signed authorization (ADR 0024, guardrail 2): items in
    # the SAME vault table, the attorney's own partition — "stored with the
    # credential" — so again nothing new to configure.
    filing_authorization_store: FilingAuthorizationStore | None = None
    # The per-filing approval (ADR 0024, guardrail 1): the records are child
    # items of the case partition — nothing new to provision — and the QUEUE
    # is the filing worker's own (FILING_QUEUE_URL). None is a legitimate
    # deployed state for the queue, as for job_queue: the image can roll out
    # ahead of the infra, and approving then answers 503 rather than
    # recording an approval no worker will ever see. The approval route is
    # the ONLY reader of `filing_queue` (tests/unit/test_filing_approval.py).
    filing_approval_store: FilingApprovalStore | None = None
    filing_queue: FilingQueue | None = None
    # The filing worker's records (ADR 0024 PR 8; insolvia_core.filings),
    # child items of the case partition again. The API READS them for the
    # approval screen and writes exactly one thing onto them: the attorney's
    # resolution of a hand-back (core/filing_outcome.py) — never a state.
    filing_store: FilingStore | None = None
    # None means "this deployment cannot verify tokens" (issue #79). It is a
    # fail-CLOSED default, not a permissive one: api/auth.py answers 401 on
    # every protected route when it is absent, and the Lambda entrypoint
    # refuses to boot without one. It stays optional only so the existing
    # public-route tests can build an ApiDependencies without one.
    jwks_provider: JwksProvider | None = None


def dependencies() -> ApiDependencies:
    """The Flask side's reach (the routes still mounted through a2wsgi)."""
    return cast("ApiDependencies", current_app.extensions["insolvia_api_dependencies"])


def request_dependencies(request: Request) -> ApiDependencies:
    return cast("ApiDependencies", request.app.state.dependencies)


#: How a FastAPI route reaches its ports: a `deps: Deps` parameter.
Deps = Annotated[ApiDependencies, Depends(request_dependencies)]
