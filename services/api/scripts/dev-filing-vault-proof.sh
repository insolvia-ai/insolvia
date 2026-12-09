#!/usr/bin/env bash
#
# Prove the filing-credential vault's guardrail on THIS MACHINE's local stack
# (ADR 0024 PR 4's done-when, ported to ADR 0030's Postgres), with fake values
# only and no AWS session:
#
#   ./services/api/scripts/dev-up.sh            # Postgres (or just its container)
#   ./services/api/scripts/dev-filing-vault-proof.sh
#
# Each half runs as its own service's DATABASE ROLE (migration 0003): the
# API's stores connect as `api`, the filing worker's as `filing`, so every
# statement the real store adapters issue is held to that role's grants. The
# compose superuser only stands in for the role switch (`options=-c role=…`;
# the roles have no password locally) and for two owner's-eye reads, marked.
#
#   1. ENROL SEALS — as `api`, under the development key: the row written to
#      filing_credentials contains neither the password nor the seed.
#   2. THE API CANNOT READ THE ENVELOPE — the `api` role asks for the sealed
#      columns through the worker's own store composition and Postgres refuses
#      (InsufficientPrivilege): the column grants, not a convention.
#   3. THE WORKER OPENS — as `filing`, insolvia_core's open path: the envelope
#      read, the open, the access-log append.
#   4. THE WRONG CONTEXT FAILS — the same envelope under another attorney's
#      context is refused by the key wrap's GCM tag.
#   5. REVOKE DESTROYS, AND THE NEXT OPEN FAILS — the row is deleted (as `api`);
#      the worker's next open raises CredentialUnavailableError.
#
# And guardrail 2, the written authorization (ADR 0024 PR 5's done-when):
#
#   0. NO SIGNATURE, NO ENROLMENT — before anything else, an enrolment for an
#      attorney with no signed authorization is refused, and nothing is stored.
#   6. WITHDRAWAL REVOKES, AND THE NEXT OPEN FAILS — a second credential is
#      enrolled and opened; the attorney withdraws; the credential row and the
#      current authorization are gone (the history says `withdrawn`), and the
#      worker's next open raises.
#
# WHAT ONLY HOLDS ON AWS, AND IS NOT CLAIMED HERE. Deployed, the envelope's
# data key is wrapped by a KMS key whose policy denies Decrypt to every
# principal but the filing worker's IAM role, so even a database dump is
# unreadable to the API. Locally the wrap is the development key, which is in
# this repo and secures nothing; nothing local can prove the key policy. Step 2
# proves the nearest local equivalent — the database grant that keeps the
# envelope from the api role — and the key policy is pinned by
# infra/modules/filing_credentials' `terraform test`, with AWS paused.
#
# The signature's fresh `auth_time` is a stand-in (the script signs in to
# nothing); the fresh-sign-in check against the real pool is the integration
# tier's (tests/integration/test_filing_authorization.py).
#
# NOTHING REAL, NOTHING PRINTED. The login is FAKE-ECF-USER, the password a
# fake literal, the TOTP seed minted from os.urandom for this run. The script
# prints outcomes, never a value. The firm id is a fixed obviously-fake one,
# so these rows never touch a seeded firm.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

die() { printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; exit 1; }

# The compose stack's throwaway superuser (services/api/docker-compose.yml).
export DATABASE_URL="${DATABASE_URL:-postgresql://insolvia:insolvia@127.0.0.1:5432/insolvia}"
[[ "$DATABASE_URL" =~ @(127\.0\.0\.1|localhost)(:|/) ]] ||
  die "DATABASE_URL is not this machine's Postgres — this proof runs locally only."
[[ -x "$API_DIR/.venv/bin/python" ]] || die "services/api/.venv is missing — run ./services/api/scripts/dev-setup.sh."
(exec 3<>/dev/tcp/127.0.0.1/5432) 2>/dev/null ||
  die "nothing on 127.0.0.1:5432 — start Postgres: ./services/api/scripts/dev-up.sh (or docker compose -f services/api/docker-compose.yml up -d --wait migrate)."
export INSOLVIA_ENV=local

exec "$API_DIR/.venv/bin/python" - <<'PY'
import base64
import os
import sys
import time
import uuid

import psycopg
from cryptography.exceptions import InvalidTag
from insolvia_core.adapters.development_keys import development_key_adapters
from insolvia_core.adapters.memory.filing_credentials import LocalCredentialOpener
from insolvia_core.adapters.postgres.access_log import PostgresAccessLog
from insolvia_core.adapters.postgres.filing_credentials import (
    PostgresFilingAuthorizationStore,
    PostgresFilingCredentialStore,
)
from insolvia_core.filing_authorization import (
    TEXT_VERSION,
    sign_authorization,
    text_json,
)
from insolvia_core.filing_credentials import (
    AuthorizationRequiredError,
    CredentialUnavailableError,
    encryption_context,
    enrol_credential,
    open_credential,
    parse_enrolment,
    revoke_credential,
    withdraw_authorization,
)

# The superuser's URL: used only to switch role, and for the owner's-eye reads.
owner_url = os.environ["DATABASE_URL"]


def as_role(role: str) -> str:
    """The same database, every session started as `role` (migration 0003)."""
    return owner_url + ("&" if "?" in owner_url else "?") + f"options=-c%20role%3D{role}"


api_url = as_role("api")
filing_url = as_role("filing")

FIRM = "proof-firm-00000000"
ATTORNEY = str(uuid.uuid4())
FILING = "proof-filing-" + uuid.uuid4().hex[:8]
password = "FAKE-ECF-PASSWORD-not-a-real-one"
seed = base64.b32encode(os.urandom(20)).decode("ascii")


def step(text: str) -> None:
    print(f"\n== {text}", flush=True)


for role, url in (("api", api_url), ("filing", filing_url)):
    with psycopg.connect(url) as conn:
        (user,) = conn.execute("SELECT current_user").fetchone()
    assert user == role, (role, user)
print("vault     : local Postgres filing_credentials, development key")
print("api half  : database role `api`; worker half: database role `filing`")

api_store = PostgresFilingCredentialStore(api_url)
api_authorizations = PostgresFilingAuthorizationStore(api_url)
api_log = PostgresAccessLog(api_url)
_, api_sealer = development_key_adapters(os.environ["INSOLVIA_ENV"])


def api_enrol(login: str, secret_seed: str):
    return enrol_credential(
        parse_enrolment({"login": login, "password": password, "totp_seed": secret_seed}),
        firm_id=FIRM,
        attorney_id=ATTORNEY,
        sealer=api_sealer,
        store=api_store,
        access_log=api_log,
        authorizations=api_authorizations,
    )


# ── 0. no signed authorization, no enrolment ────────────────────
step("0. enrol before signing the authorization (guardrail 2)")
try:
    api_enrol("FAKE-ECF-USER", seed)
except AuthorizationRequiredError as refusal:
    print(f"REFUSED: AuthorizationRequiredError: {refusal}")
else:
    sys.exit("FAIL: a credential enrolled without a signed authorization")
assert api_store.list_for_attorney(FIRM, ATTORNEY) == ()
print("nothing was sealed or stored for this attorney")

step("0b. the attorney signs the current text")
now = time.time()
signed = sign_authorization(
    {"text_version": TEXT_VERSION, "text_digest": text_json()["digest"]},
    firm_id=FIRM,
    attorney_id=ATTORNEY,
    # The API passes the token's auth_time; this script signs in to
    # nothing, so it stands in a just-now one (see the header).
    authenticated_at=int(now),
    now=now,
    store=api_authorizations,
    access_log=api_log,
)
print(f"signed authorization {signed.authorization_id}: version {signed.text_version}, sha256 {signed.text_digest[:12]}...")

# ── 1. enrol, as the API's stand-in ─────────────────────────────
step("1. enrol seals (as the `api` role)")
credential = api_enrol("FAKE-ECF-USER", seed)
print(f"enrolled under authorization {credential.authorization_ref}")
with psycopg.connect(owner_url) as conn:  # the owner's eye: the whole row
    stored = conn.execute(
        "SELECT * FROM filing_credentials WHERE credential_id = %s",
        (credential.credential_id,),
    ).fetchone()
assert stored is not None
assert password not in repr(stored) and seed not in repr(stored)
print(f"sealed credential {credential.credential_id}; row has {len(stored)} columns")
print("the stored row contains neither the password nor the seed")

# ── 2. the api role is refused the envelope ─────────────────────
step("2. the `api` role reads the vault through the worker's own composition")
context = encryption_context(
    firm_id=FIRM, attorney_id=ATTORNEY, credential_id=credential.credential_id
)
try:
    PostgresFilingCredentialStore(api_url, opens=True).get(
        FIRM, ATTORNEY, credential.credential_id
    )
except psycopg.errors.InsufficientPrivilege as refusal:
    print(f"REFUSED: InsufficientPrivilege: {str(refusal).splitlines()[0]}")
else:
    sys.exit("FAIL: the api role read the sealed columns")

# ── 3. the worker's role opens ──────────────────────────────────
step("3. the filing worker opens it (as the `filing` role)")
# The filing worker's composition (opens=True), on the filing role's grants.
worker_store = PostgresFilingCredentialStore(filing_url, opens=True)
worker_log = PostgresAccessLog(filing_url)
worker_opener = LocalCredentialOpener()
worker_authorizations = PostgresFilingAuthorizationStore(filing_url)


def worker_open(credential_id=None):
    return open_credential(
        firm_id=FIRM,
        attorney_id=ATTORNEY,
        credential_id=credential_id or credential.credential_id,
        filing_id=FILING,
        purpose="dev_proof",
        opener=worker_opener,
        store=worker_store,
        authorizations=worker_authorizations,
        access_log=worker_log,
    )


secret = worker_open()
assert secret.password == password and secret.totp_seed == seed
print("OPENED: the plaintext matches what was sealed (values not printed)")
print(f"access row written: credential.open, filing {FILING}, purpose dev_proof")

# ── 4. the wrong context fails ──────────────────────────────────
step("4. the worker opens the same envelope under another attorney's context")
try:
    worker_opener.open(credential.envelope, context={**context, "attorney_id": str(uuid.uuid4())})
except InvalidTag:
    print("REFUSED: InvalidTag — the key wrap is bound to the sealing context")
else:
    sys.exit("FAIL: an envelope opened under the wrong context")

# ── 5. revoke destroys; the next open fails ─────────────────────
step("5. revoke (as the `api` role), then the worker opens again")
assert revoke_credential(
    credential.credential_id,
    firm_id=FIRM,
    attorney_id=ATTORNEY,
    store=api_store,
    access_log=api_log,
)
print(f"revoked: item present afterwards? {api_store.get(FIRM, ATTORNEY, credential.credential_id) is not None}")
try:
    worker_open()
except CredentialUnavailableError:
    print("REFUSED: CredentialUnavailableError — nothing left to open")
else:
    sys.exit("FAIL: a revoked credential opened")

# ── 6. withdrawal revokes; the next open fails ──────────────────
step("6. enrol a second login, the worker opens it, then the attorney withdraws")
second_seed = base64.b32encode(os.urandom(20)).decode("ascii")
second = api_enrol("FAKE-ECF-USER-2", second_seed)
assert worker_open(second.credential_id).totp_seed == second_seed
print("OPENED by the worker while the authorization is in force")
destroyed = withdraw_authorization(
    firm_id=FIRM,
    attorney_id=ATTORNEY,
    authorizations=api_authorizations,
    store=api_store,
    access_log=api_log,
)
print(f"withdrawn: {destroyed} credential(s) destroyed")
print(f"credential item present afterwards? {api_store.get(FIRM, ATTORNEY, second.credential_id) is not None}")
print(f"current authorization present afterwards? {api_authorizations.get_current(FIRM, ATTORNEY) is not None}")
with psycopg.connect(owner_url) as conn:  # the owner's eye: the history row
    (history,) = conn.execute(
        "SELECT item FROM filing_authorizations WHERE authorization_id = %s",
        (signed.authorization_id,),
    ).fetchone()
print(f"history record kept: status {history['status']}, withdrawn at {history['withdrawnAt']}")
try:
    worker_open(second.credential_id)
except CredentialUnavailableError:
    print("REFUSED: CredentialUnavailableError - withdrawn, nothing left to open")
else:
    sys.exit("FAIL: a credential opened after its authorization was withdrawn")
try:
    api_enrol("FAKE-ECF-USER-3", seed)
except AuthorizationRequiredError:
    print("REFUSED: a new enrolment after withdrawal - AuthorizationRequiredError")
else:
    sys.exit("FAIL: a credential enrolled after the authorization was withdrawn")

print("\nALL HELD: guardrail 3's local half (steps 1-5) and guardrail 2 (steps 0 and 6).")
PY
