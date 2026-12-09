#!/usr/bin/env bash
#
# Filing worker developer bootstrap: shared tools, then a Python 3.12 venv
# with runtime + dev dependencies (the same set filing-pr.yml installs). It
# touches no AWS and runs no Terraform: the unit tier (dev-test.sh) needs
# none — the fake CM/ECF runs in-process on loopback.
#
# dev-up.sh and dev-filing-proof.sh still drive this machine's per-machine
# dev queue and role, which scripts/dev-aws-setup.sh provisions and wires
# into services/filing/.env. That stack is paused with AWS
# (docs/runbooks/aws-paused.md); run dev-aws-setup.sh yourself when it is back.
#
# IDEMPOTENT: an existing venv is reused, and pip re-resolves the pins to a
# no-op.
#
# Usage:
#   ./services/filing/scripts/dev-setup.sh
#   ./services/filing/scripts/dev-setup.sh --check    # report only
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FILING_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"

CHECK_ONLY=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) CHECK_ONLY=1 ;;
    --help|-h)
      printf 'Usage: %s [--check]\n' "$0"
      printf 'Runs shared tool setup and the filing venv. Touches no AWS.\n'
      exit 0
      ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; exit 1 ;;
  esac
  shift
done

log()  { printf '\033[1;34m[filing-setup]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[ ok ]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[warn]\033[0m %s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

log "checking shared developer dependencies..."
if [[ "$CHECK_ONLY" -eq 1 ]]; then
  "$REPO_ROOT/scripts/dev-setup.sh" --check
else
  "$REPO_ROOT/scripts/dev-setup.sh"
fi

VENV="$FILING_DIR/.venv"

if [[ "$CHECK_ONLY" -eq 1 ]]; then
  if [[ -x "$VENV/bin/python" ]]; then
    ok "venv present: $VENV ($("$VENV/bin/python" --version))"
  else
    warn "venv missing (would: python3.12 -m venv $VENV + pip install)"
  fi
else
  if ! have python3.12; then
    warn "python3.12 not on PATH after shared setup — cannot create the venv."
    exit 1
  fi

  if [[ ! -x "$VENV/bin/python" ]]; then
    log "creating venv at $VENV ..."
    python3.12 -m venv "$VENV"
  else
    ok "venv already present: $VENV"
  fi

  log "installing Python dependencies (runtime + dev)..."
  "$VENV/bin/pip" install --quiet --upgrade pip
  # FROM THE SERVICE DIRECTORY, not from wherever this script was invoked:
  # requirements.txt installs packages/insolvia_core by the RELATIVE path
  # `../../packages/insolvia_core`, and pip resolves that against the current
  # working directory, not the requirements file. Run from the repo root it
  # fails with "Invalid requirement ... looks like a path" — which is how CI
  # (working-directory: services/<x>) never saw this and a laptop did.
  (cd "$FILING_DIR" && "$VENV/bin/pip" install --quiet -r requirements.txt -r requirements-dev.txt)
fi

ok "Filing worker is ready."
log "    ./services/filing/scripts/dev-up.sh     # the fake CM/ECF + the worker (needs the paused per-machine AWS stack)"
log "    ./services/filing/scripts/dev-test.sh   # ruff + mypy + pytest, same as CI"
