"""The body of dev-filing-proof.sh — run it through that script, which checks
it is aimed at this machine's local stack and sets the path. Prints outcomes
and ids, never a value."""

from __future__ import annotations

import dataclasses
import json
import os
import sys
import time
import uuid
from datetime import UTC, datetime

import psycopg
from fake_cmecf import FakeCmEcf
from insolvia_api.adapters.memory.filing_queue import MemoryFilingQueue
from insolvia_api.adapters.postgres.filing_approval_store import (
    PostgresFilingApprovalStore,
)
from insolvia_api.adapters.postgres.packet_store import PostgresPacketStore
from insolvia_api.core.filing_approval import approve_filing, basis_for_case
from insolvia_api.core.filing_outcome import parse_resolution, resolve_filing
from insolvia_api.core.jobs import new_job
from insolvia_api.core.packet_assembly import (
    PACKET_ASSEMBLY_KIND,
    CaseData,
    PacketAssemblyDeps,
    run_packet_assembly,
)
from insolvia_core import courts
from insolvia_core.adapters.aws.document_blobs import S3DocumentBlobStore
from insolvia_core.adapters.development_keys import development_key_adapters
from insolvia_core.adapters.memory.filing_credentials import LocalCredentialOpener
from insolvia_core.adapters.postgres.access_log import PostgresAccessLog
from insolvia_core.adapters.postgres.case_entity_store import PostgresCaseEntityStore
from insolvia_core.adapters.postgres.case_store import PostgresCaseStore
from insolvia_core.adapters.postgres.connection import connect
from insolvia_core.adapters.postgres.debtor_store import PostgresDebtorStore
from insolvia_core.adapters.postgres.document_store import PostgresDocumentStore
from insolvia_core.adapters.postgres.filing_credentials import (
    PostgresFilingAuthorizationStore,
    PostgresFilingCredentialStore,
)
from insolvia_core.adapters.postgres.filing_store import PostgresFilingStore
from insolvia_core.adapters.postgres.tax_id_store import PostgresTaxIdStore
from insolvia_core.cases import FILING_WORKER_ACTOR, assign_case
from insolvia_core.errors import ConflictError
from insolvia_core.filing_authorization import (
    TEXT_VERSION,
    sign_authorization,
    text_json,
)
from insolvia_core.filing_credentials import (
    enrol_credential,
    parse_enrolment,
    withdraw_authorization,
)
from insolvia_core.tax_ids import TaxIdInput, store_tax_id
from insolvia_filing.adapters.http.fenced_client import FencedHttpClient
from insolvia_filing.core.config import load_config
from insolvia_filing.core.drivers.fake import FakeCmEcfDriver
from insolvia_filing.core.worker import FilingDeps, run_filing
from insolvia_filing.entrypoints.compose import compose
from tests.unit.test_packet_assembly import reference_case_data

# The superuser's URL: used only to switch role, and for one owner's-eye read.
DATABASE_URL = os.environ["DATABASE_URL"]
BUCKET = os.environ["CASE_DOCUMENT_BUCKET"]
FIRM = "proof-firm-00000000"
ATTORNEY = str(uuid.uuid4())


def step(text: str) -> None:
    print(f"\n== {text}", flush=True)


def fail(text: str) -> None:
    sys.exit(f"FAIL: {text}")


def as_role(role: str) -> str:
    """The same database, every session started as `role` (migration 0003)."""
    joiner = "&" if "?" in DATABASE_URL else "?"
    return f"{DATABASE_URL}{joiner}options=-c%20role%3D{role}"


API_URL, WORKER_URL, FILING_URL = (as_role(r) for r in ("api", "worker", "filing"))
for role, url in (("api", API_URL), ("worker", WORKER_URL), ("filing", FILING_URL)):
    with psycopg.connect(url) as conn:
        row = conn.execute("SELECT current_user").fetchone()
    assert row is not None
    assert row[0] == role, (role, row)
print("roles     : API as `api`, packet assembly as `worker`, filing as `filing`")
print(f"bucket    : {BUCKET} on the local S3 server")

# ── The API's half, as the `api` role ───────────────────────────
case_store = PostgresCaseStore(API_URL)
debtor_store = PostgresDebtorStore(API_URL)
entity_store = PostgresCaseEntityStore(API_URL)
packet_store = PostgresPacketStore(API_URL)
access_log = PostgresAccessLog(API_URL)
tax_id_store = PostgresTaxIdStore(API_URL)
tax_id_cipher, sealer = development_key_adapters("local")
credentials = PostgresFilingCredentialStore(API_URL)
authorizations = PostgresFilingAuthorizationStore(API_URL)
approvals = PostgresFilingApprovalStore(API_URL)
# The API's view of the filing records (ADR 0024 PR 8): the resolution of a
# hand-back is the API's write.
api_filings = PostgresFilingStore(API_URL)
# SQS is gone locally (ADR 0030): the API's own local queue records the wire
# message, and deliver() hands that exact body to the worker.
queue = MemoryFilingQueue()
blobs = S3DocumentBlobStore(
    BUCKET, endpoint_url=os.environ["CASE_DOCUMENT_ENDPOINT_URL"]
)
documents = PostgresDocumentStore(API_URL)
# Packet assembly is the pipeline worker's job, so it runs as `worker`.
assembly = PacketAssemblyDeps(
    case_store=PostgresCaseStore(WORKER_URL),
    debtor_store=PostgresDebtorStore(WORKER_URL),
    entity_store=PostgresCaseEntityStore(WORKER_URL),
    packet_store=PostgresPacketStore(WORKER_URL),
    blobs=blobs,
    access_log=PostgresAccessLog(WORKER_URL),
    tax_id_store=PostgresTaxIdStore(WORKER_URL),
    tax_id_cipher=tax_id_cipher,
)
release = courts.resolve(datetime.now(UTC).date())
district = release.district("flmb")
assert district is not None
reference = reference_case_data()

court = FakeCmEcf(slow_seconds=4.0, hang_seconds=4.0)
court.start()
account = court.account_json()
print(f"fake court: {court.base_url} (in-process, loopback)")

now = time.time()
sign_authorization(
    {"text_version": TEXT_VERSION, "text_digest": text_json()["digest"]},
    firm_id=FIRM,
    attorney_id=ATTORNEY,
    authenticated_at=int(now),
    now=now,
    store=authorizations,
    access_log=access_log,
)
login = enrol_credential(
    parse_enrolment(
        {
            "login": account["login"],
            "password": account["password"],
            "totp_seed": account["totp_seed"],
            "courts": ["flmb"],
        }
    ),
    firm_id=FIRM,
    attorney_id=ATTORNEY,
    sealer=sealer,
    store=credentials,
    access_log=access_log,
    authorizations=authorizations,
)
print(
    f"signed the authorization; enrolled the FAKE court's login {login.credential_id}"
)


def ready_case() -> str:
    """A fresh copy of the reference case under the fake firm, assembled for
    real into the local bucket."""
    case_id = str(uuid.uuid4())
    case = dataclasses.replace(
        reference.case,
        id=case_id,
        firm_id=FIRM,
        court="flmb",
        division=district.divisions[0].code,
        district=district.name,
    )
    case_store.create(case, assign_case(case, subject=ATTORNEY, assigned_by=ATTORNEY))
    for debtor in reference.debtors:
        debtor_store.create(dataclasses.replace(debtor, case_id=case_id))
        digits = reference.tax_ids.get(debtor.filing_role)
        if debtor.tax_id is not None and digits is not None:
            store_tax_id(
                TaxIdInput(kind=debtor.tax_id.kind, value=digits),
                existing=debtor.tax_id,
                firm_id=FIRM,
                case_id=case_id,
                cipher=tax_id_cipher,
                store=tax_id_store,
            )
    for member in dataclasses.fields(CaseData):
        if member.name in ("case", "debtors", "tax_ids"):
            continue
        for entity in getattr(reference, member.name):
            entity_store.create(dataclasses.replace(entity, case_id=case_id))
    result = run_packet_assembly(
        new_job(PACKET_ASSEMBLY_KIND, case_id=case_id, created_by=ATTORNEY), assembly
    )
    if result["outcome"] != "assembled":
        fail(f"assembly did not assemble: {result.get('problems')}")
    return case_id


def approve(case_id: str):
    stored = case_store.read_for_worker(case_id)
    assert stored is not None
    data, basis = basis_for_case(
        stored,
        debtor_store=debtor_store,
        entity_store=entity_store,
        packet_store=packet_store,
        as_of=datetime.now(UTC).date(),
    )
    if not basis.ready:
        fail(f"the reference case is not ready: {basis.blockers}")
    at = time.time()
    return approve_filing(
        {"digest": basis.digest, "credential_id": login.credential_id},
        data=data,
        basis=basis,
        firm_id=FIRM,
        attorney_id=ATTORNEY,
        role="attorney",
        authenticated_at=int(at),
        now=at,
        credentials=credentials,
        authorizations=authorizations,
        approvals=approvals,
        filings=api_filings,
        queue=queue,
        access_log=access_log,
    )


# ── The worker's half, as the `filing` role ─────────────────────
# The worker's own composition, on the filing role's grants. compose() names
# the deployed KMS keys by the case table's name and builds S3 with no
# endpoint; those three AWS adapters are swapped for their local stand-ins,
# and every store it composes is kept as it is.
worker: FilingDeps = dataclasses.replace(
    compose(
        load_config(
            {
                "INSOLVIA_ENV": "local",
                "DATABASE_URL": FILING_URL,
                "CASE_TABLE_NAME": "insolvia-local-cases",
                "CASE_DOCUMENT_BUCKET": BUCKET,
                "FAKE_CMECF_URL": court.base_url,
                "FILING_SUBMISSIONS_ENABLED": "true",
            }
        )
    ),
    blobs=blobs,
    opener=LocalCredentialOpener(),
    tax_id_cipher=tax_id_cipher,
)
worker_filings = PostgresFilingStore(FILING_URL)


def take(case_id: str) -> str:
    """This case's one message off the local queue, as its wire body."""
    ours = [m for m in queue.messages if m["case_id"] == case_id]
    if len(ours) != 1:
        fail(f"expected one message for case {case_id}, found {len(ours)}")
    queue.messages.remove(ours[0])
    return json.dumps(ours[0])


def deliver(case_id: str, deps: FilingDeps = worker, body: str | None = None):
    """Run this case's job through the worker — the poller's loop, one
    message. `body` redelivers one already taken."""
    return run_filing(body or take(case_id), deps)


def filing_of(case_id: str, approval):
    stored = worker_filings.get(case_id, approval.filing_id)
    assert stored is not None
    return stored


def case_facts(case_id: str):
    """The case as stored, its match key (read off the raw row — it is
    never on the wire), and its lifecycle history."""
    case = case_store.read_for_worker(case_id)
    assert case is not None
    with connect(DATABASE_URL) as conn:  # the owner's eye: a column off the wire
        row = conn.execute(
            "SELECT case_number_key FROM cases WHERE id = %s", (case_id,)
        ).fetchone()
    assert row is not None
    return case, row["case_number_key"], case_store.status_history(case_id)


def show_case(case_id: str) -> None:
    case, key, history = case_facts(case_id)
    print(
        f"case      : status={case.status} caseNumber={case.case_number}"
        f" filedAt={case.filed_at} caseNumberKey={key}"
    )
    for row in history:
        print(
            f"history   : {row.from_status} -> {row.to_status} by {row.changed_by}"
            f" (filing {row.filing_id}) at {row.changed_at}"
        )


# ── 1. files end to end ─────────────────────────────────────────
step("1. a ready case, approved, filed by the worker (as `filing`) against the fake")
court.reset_counts()
case_id = ready_case()
approval = approve(case_id)
print(f"case {case_id}: approved {approval.approval_id}; one message on the queue")
body = take(case_id)
if set(json.loads(body)) != {"kind", "version", "approval_id", "filing_id", "case_id"}:
    fail("the filing job carries more than its five ids-only keys")
result = deliver(case_id, body=body)
filed = filing_of(case_id, approval)
print(f"outcome   : {result.outcome}")
if result.outcome != "filed":
    fail(f"the reference case did not file: {result.outcome} ({result.reason})")
print(f"history   : {' -> '.join(s.state for s in filed.history)}")
print(
    f"court     : case number {filed.confirmation.case_number},"
    f" filed at {filed.confirmation.filed_at}"
)
print(
    f"fake court: {court.submissions} submission(s),"
    f" {court.uploads} document(s) received"
)
if result.outcome != "filed" or court.submissions != 1:
    fail("the reference case did not file exactly once")
receipt = documents.get(case_id, filed.receipt_document_id)
assert receipt is not None
pdf = blobs.get_bytes(receipt.storage_ref)
page = blobs.get_bytes(filed.confirmation.page_ref)
if not pdf or not pdf.startswith(b"%PDF") or not page:
    fail("the receipt or the court's page was not stored")
print(
    f"receipt   : document {receipt.id} ({receipt.kind}, {len(pdf)} bytes)"
    f" at {receipt.storage_ref}"
)
print(f"page      : {filed.confirmation.page_ref} ({len(page)} bytes)")
print(f"follow-ups: {list(filed.follow_ups)}")
show_case(case_id)
case, key, history = case_facts(case_id)
if (
    case.status != "filed"
    or case.case_number != filed.confirmation.case_number
    or case.filed_at != filed.confirmation.filed_at[:10]
    or key != f"flmb:{filed.confirmation.case_number}"
    or [(h.to_status, h.changed_by, h.filing_id) for h in history]
    != [("filed", FILING_WORKER_ACTOR, approval.filing_id)]
):
    fail("the worker's filed did not file the case, once, in the same write")
stored_case = case_store.read_for_worker(case_id)
assert stored_case is not None
_, after = basis_for_case(
    stored_case,
    debtor_store=debtor_store,
    entity_store=entity_store,
    packet_store=packet_store,
    as_of=datetime.now(UTC).date(),
)
print(f"approvable: blockers={list(after.blockers)} (the pins are frozen)")
if "filed" not in after.blockers:
    fail("a filed case could still be approved")
# ADR 0024 PR 9: the fake opened the case from Debtor.txt, built by the role
# with each debtor's tax id opened through its TaxIdOpen grant.
print(f"case upload: {court.case_uploads} Debtor.txt accepted by the fake court")
if court.case_uploads != 1:
    fail("the Case Upload file did not reach the fake court")

# ── 2. a redelivered job ────────────────────────────────────────
step("2. the same job delivered again")
again = deliver(case_id, body=body)
print(f"outcome   : {again.outcome} ({again.reason})")
print(f"fake court: {court.submissions} submission(s)")
if again.outcome != "noop" or court.submissions != 1:
    fail("a redelivered job submitted again")
if len(case_facts(case_id)[2]) != 1:
    fail("a redelivered job wrote a second history row")


# ── 3. a crash after the final submit ───────────────────────────
class Crash(BaseException):
    """A process dying after the click — nothing in the worker catches it."""


class CrashAfterSubmit:
    def __init__(self, base_url: str) -> None:
        self._inner = FakeCmEcfDriver(base_url)

    @property
    def driver_id(self) -> str:
        return self._inner.driver_id

    @property
    def base_urls(self):
        return self._inner.base_urls

    @property
    def case_upload(self) -> bool:
        return self._inner.case_upload

    def start(self, http):
        session = self._inner.start(http)
        submit = session.final_submit

        def submit_then_die():
            submit()
            raise Crash

        session.final_submit = submit_then_die
        return session


step("3. the worker dies right after the final submit; the job is redelivered")
court.reset_counts()
case_id = ready_case()
approval = approve(case_id)
crashing = dataclasses.replace(
    worker, fake_driver=lambda: CrashAfterSubmit(court.base_url)
)
body = take(case_id)
try:
    run_filing(body, crashing)
except Crash:
    pass
else:
    fail("the crash run did not happen")
print(
    f"crashed   : record left at {filing_of(case_id, approval).state};"
    " the message was never acknowledged"
)
redelivered = deliver(case_id, body=body)
print(f"redelivery: {redelivered.outcome} ({redelivered.reason})")
print(f"fake court: {court.submissions} submission(s)")
if redelivered.outcome != "outcome_unknown" or court.submissions != 1:
    fail("a crash after the final submit was retried")

# ── 4. every fault mode ─────────────────────────────────────────
step("4. every fault mode, one fresh case each")
EXPECTED = {
    "bad_login": "handed_back",
    "totp_rejected": "handed_back",
    "slow": "handed_back",
    "upload_500": "handed_back",
    "duplicate_case": "handed_back",
    "unexpected_screen": "handed_back",
    "timeout_after_submit": "outcome_unknown",
    "receipt_missing": "outcome_unknown",
}
# A two-second request timeout, so the slow and hang faults (four seconds)
# exceed it; the deployed default is a minute.
quick = dataclasses.replace(
    worker, http=lambda: FencedHttpClient(worker.fence, timeout=2.0)
)
for fault, expected in EXPECTED.items():
    court.reset_counts()
    court.set_fault(fault)
    case_id = ready_case()
    approval = approve(case_id)
    outcome = deliver(case_id, quick)
    stored = filing_of(case_id, approval)
    note = stored.hand_back
    print(
        f"{fault:21} -> {stored.state:15} reason={note.reason if note else None:28}"
        f" submissions={court.submissions}"
    )
    if stored.state != expected or note is None or outcome.outcome != expected:
        fail(f"{fault} did not end {expected}")
court.set_fault("none")


# ── 5. a hand-back, resolved by the attorney ────────────────────
def resolve(case_id: str, approval, body: dict[str, object]):
    """The API's resolution, as the developer standing in for its role."""
    case = case_store.read_for_worker(case_id)
    assert case is not None
    return resolve_filing(
        parse_resolution({"docket_checked": True, **body}),
        filing=filing_of(case_id, approval),
        case=case,
        principal=ATTORNEY,
        now=time.time(),
        filings=api_filings,
        documents=documents,
        access_log=access_log,
    )


step("5a. handed back (the court refused the login); the attorney files it themself")
court.reset_counts()
court.set_fault("bad_login")
case_id = ready_case()
approval = approve(case_id)
outcome = deliver(case_id)
court.set_fault("none")
print(f"worker    : {outcome.outcome} ({outcome.reason})")
by_hand = f"6:26-bk-{20000 + int(time.time()) % 10000:05d}-FAK"
today = datetime.now(UTC).date().isoformat()
resolved = resolve(
    case_id, approval, {"outcome": "filed", "case_number": by_hand, "filed_at": today}
)
print(
    f"resolved  : {resolved.resolution.outcome} by the attorney,"
    f" docket checked at {resolved.resolution.docket_checked_at}"
)
show_case(case_id)
case, key, history = case_facts(case_id)
if (
    case.status != "filed"
    or case.case_number != by_hand
    or key != f"flmb:{by_hand.rsplit('-', 1)[0]}"
    or [(h.to_status, h.changed_by, h.filing_id) for h in history]
    != [("filed", ATTORNEY, approval.filing_id)]
):
    fail("a hand-back resolved as filed did not file the case")

step("5b. handed back; the attorney checked the docket: NOT filed; approve again")
court.reset_counts()
court.set_fault("bad_login")
case_id = ready_case()
approval = approve(case_id)
deliver(case_id)
court.set_fault("none")
try:
    approve(case_id)
except ConflictError as refused_while_unresolved:
    print(f"refused   : {refused_while_unresolved}")
else:
    fail("a second approval was made over an unresolved hand-back")
resolve(case_id, approval, {"outcome": "not_filed"})
second = approve(case_id)
print(f"approved  : {second.approval_id} (a new filing, {second.filing_id})")
outcome = deliver(case_id)
print(f"worker    : {outcome.outcome}; fake court {court.submissions} submission(s)")
show_case(case_id)
if outcome.outcome != "filed" or court.submissions != 1:
    fail("the case freed by not_filed did not file exactly once")

# ── 6. the role is narrow ───────────────────────────────────────
step("6. what the worker's own stores may NOT do, as `filing`")


def refused(what: str, call) -> None:
    try:
        call()
    except psycopg.errors.InsufficientPrivilege:
        print(f"REFUSED   : {what} (InsufficientPrivilege)")
        return
    fail(f"the filing role was allowed to {what}")


refused(
    "destroy a stored court login",
    lambda: worker.credentials.delete(FIRM, ATTORNEY, login.credential_id),
)
refused(
    "write a tax id",
    lambda: worker.tax_id_store.put(
        case_id, tax_id_store.get(case_id, reference.debtors[0].tax_id.ref)
    ),
)

# ── clean up ────────────────────────────────────────────────────
step("clean up")
destroyed = withdraw_authorization(
    firm_id=FIRM,
    attorney_id=ATTORNEY,
    authorizations=authorizations,
    store=credentials,
    access_log=access_log,
)
court.stop()
print(
    f"withdrew the authorization; {destroyed} fake login destroyed; fake court stopped"
)
print(
    "\nALL HELD: filed end to end once as the worker's role, and the case filed with"
    " the court's number, date, match key and one history row in the same write; a"
    " redelivery and a crash after the submit never submitted again; every fault"
    " mode stopped with a reason; a hand-back resolved as filed filed the case, and"
    " one resolved as not filed freed it for a new approval that filed once; the"
    " role is refused outside its grants."
)
