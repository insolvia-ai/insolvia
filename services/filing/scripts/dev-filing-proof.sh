#!/usr/bin/env bash
#
# Prove the filing worker (ADR 0024 PR 7) on THIS MACHINE's local stack — its
# Postgres, the local S3 server, the development keys — against the fake
# CM/ECF, with each half on its own service's DATABASE ROLE (migration 0003).
# No AWS session. Fake values only:
#
#   ./services/api/scripts/dev-up.sh       (Postgres and the local S3 server)
#   ./services/filing/scripts/dev-filing-proof.sh
#
# The API's half (writing a ready case, signing the authorization, enrolling
# the fake court's login in the vault, approving, resolving a hand-back) runs
# as `api`; packet assembly as `worker`, the pipeline worker's role; the
# filing worker as `filing`, through its own composition (entrypoints/
# compose.py) with only its AWS adapters swapped for their local stand-ins.
# The compose superuser only switches role, and reads one column the API
# never serves. Each scenario is a fresh copy of the API unit tier's reference
# case under the fake firm `proof-firm-00000000`, because a consumed approval
# is never re-approvable (PR 6).
#
#   1. FILES END TO END: approve -> one ids-only message on the API's queue ->
#      the worker consumes the approval, opens the fake login through the
#      vault, signs in with a real TOTP, uploads (Debtor.txt first, built with
#      each debtor's sealed tax id — ADR 0024 PR 9), re-checks, marks, submits
#      ONCE, and stores the receipt with the case.
#   2. A REDELIVERED JOB (the same body run again) is a no-op: still one
#      submission.
#   3. A CRASH AFTER THE FINAL SUBMIT, then redelivery: outcome_unknown, never
#      retried — still one submission.
#   4. EVERY FAULT MODE ends handed_back or outcome_unknown, with a reason.
#   5. A HAND-BACK RESOLVED by the attorney: filed by hand files the case;
#      not filed frees it for a new approval that files once.
#   6. THE ROLE IS NARROW: the worker's own stores, as `filing`, may neither
#      destroy a stored login nor write a tax id.
#
# WHAT ONLY HOLDS ON AWS, AND IS NOT CLAIMED HERE. The queue is the API's
# local in-memory one, not SQS, so redelivery is the same body run again —
# the never-twice guarantee lives in the filing record in Postgres, which is
# real here. The deployed role's S3 prefix limits and its Decrypt-only,
# tax-id-context-only grant on the case key have no local equivalent: the
# local S3 server has one credential and the development key is in this
# repo. Those are pinned by infra/modules/filing_worker's Terraform, with AWS
# paused.
#
# WHAT IS LEFT BEHIND: one case per scenario under the fake firm, its packet
# and receipt in the local bucket — cleared by `docker compose down -v` in
# services/api. Every fake login is destroyed at the end by withdrawing the
# authorization. Nothing real is used; nothing secret is printed.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FILING_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
API_DIR="$REPO_ROOT/services/api"
PROOF="$FILING_DIR/scripts/dev_filing_proof.py"

die() { printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; exit 1; }

# The compose stack's throwaways (services/api/docker-compose.yml).
export DATABASE_URL="${DATABASE_URL:-postgresql://insolvia:insolvia@127.0.0.1:5432/insolvia}"
[[ "$DATABASE_URL" =~ @(127\.0\.0\.1|localhost)(:|/) ]] ||
  die "DATABASE_URL is not this machine's Postgres — this proof runs locally only."
[[ -x "$FILING_DIR/.venv/bin/python" ]] || die "services/filing/.venv is missing — run ./services/filing/scripts/dev-setup.sh."
for port in 5432 9000; do
  (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null ||
    die "nothing on 127.0.0.1:$port — start Postgres and the local S3 server: ./services/api/scripts/dev-up.sh."
done
export CASE_DOCUMENT_BUCKET=insolvia-local-case-documents
export CASE_DOCUMENT_ENDPOINT_URL=http://127.0.0.1:9000
export AWS_ACCESS_KEY_ID=insolvia AWS_SECRET_ACCESS_KEY=insolvia-local AWS_DEFAULT_REGION=us-east-1
unset AWS_PROFILE AWS_SESSION_TOKEN
export INSOLVIA_ENV=local
export PYTHONPATH="$FILING_DIR/src:$API_DIR/src:$FILING_DIR/fake:$API_DIR"

cd "$API_DIR"
exec "$FILING_DIR/.venv/bin/python" "$PROOF"
