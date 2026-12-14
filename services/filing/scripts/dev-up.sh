#!/usr/bin/env bash
#
# Run the filing worker locally, with no AWS session: the FAKE CM/ECF on
# 127.0.0.1, and the worker polling the local SQS server's filing queue
# (ElasticMQ, in services/api's compose stack) as the `filing` database role.
#
#   ./services/api/scripts/dev-up.sh                    # first, in another shell
#   ./services/filing/scripts/dev-up.sh                 # fault: none
#   ./services/filing/scripts/dev-up.sh --fault slow    # any of fake_cmecf.FAULTS
#
# Then approve a filing in the app's packet screen and watch it file against
# the fake (./services/filing/scripts/dev-filing-proof.sh drives the whole
# flow itself instead). The fake's counters are at
# http://127.0.0.1:${FAKE_CMECF_PORT:-8790}/__fake/state.
#
# The fake is the only court this worker can reach: INSOLVIA_ENV=local's
# host fence allows loopback alone (core/fence.py), and FAKE_CMECF_URL is
# refused outside local. Enrol the FAKE's account (GET /__fake/account) — never
# a real PACER login — through the app's credential screen.
#
# Keys and documents are the API stack's: no CASE_TABLE_NAME, so compose()
# opens the vault and tax ids under the development-only key the local API
# seals with, and reads the bucket on the local S3 server.
#
# Ctrl-C stops both.
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FILING_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
VENV="$FILING_DIR/.venv"
PORT="${FAKE_CMECF_PORT:-8790}"
FAULT=none

while [[ $# -gt 0 ]]; do
  case "$1" in
    --fault) [[ $# -ge 2 ]] || { printf '%s\n' '--fault requires a value.' >&2; exit 1; }; FAULT="$2"; shift ;;
    --help|-h) sed -n '2,25p' "$0"; exit 0 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; exit 1 ;;
  esac
  shift
done

if [[ ! -x "$VENV/bin/python" ]]; then
  printf '\033[1;33m[warn]\033[0m venv missing — run ./services/filing/scripts/dev-setup.sh first.\n' >&2
  exit 1
fi
for port in 5432 9000 9324; do
  (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || {
    printf '\033[1;33m[warn]\033[0m nothing on 127.0.0.1:%s — start the API stack first: ./services/api/scripts/dev-up.sh.\n' "$port" >&2
    exit 1
  }
done

export INSOLVIA_ENV=local
# The machine's one Postgres (ADR 0030), as the `filing` role (migration 0003):
# the one role that reads the vault's envelope, and what the deployed worker
# logs in as.
export DATABASE_URL="postgresql://insolvia:insolvia@127.0.0.1:5432/insolvia?options=-c%20role%3Dfiling"
export CASE_DOCUMENT_BUCKET=insolvia-local-case-documents
export CASE_DOCUMENT_ENDPOINT_URL=http://127.0.0.1:9000
export FILING_QUEUE_URL=http://127.0.0.1:9324/000000000000/insolvia-local-filing
export AWS_ENDPOINT_URL_SQS=http://127.0.0.1:9324
# The local servers' throwaways (services/api/docker-compose.yml). Any AWS
# session in this shell is dropped, so nothing here can reach a real account.
export AWS_ACCESS_KEY_ID=insolvia AWS_SECRET_ACCESS_KEY=insolvia-local AWS_DEFAULT_REGION=us-east-1
unset AWS_PROFILE AWS_SESSION_TOKEN CASE_TABLE_NAME FILING_WORKER_ROLE_ARN
# The kill switch's local stand-in: on, because the fake is the only court
# this worker can reach.
export FILING_SUBMISSIONS_ENABLED=true
export FAKE_CMECF_URL="http://127.0.0.1:${PORT}"
export PYTHONPATH="$FILING_DIR/src:$FILING_DIR/../api/src:$FILING_DIR/fake"

cd "$FILING_DIR"
"$VENV/bin/python" -m fake_cmecf --port "$PORT" --fault "$FAULT" &
fake_pid=$!
trap 'kill "$fake_pid" 2>/dev/null || true' EXIT INT TERM
sleep 1
"$VENV/bin/python" -m insolvia_filing.entrypoints.filing_poller
