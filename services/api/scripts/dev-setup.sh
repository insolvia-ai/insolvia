#!/usr/bin/env bash
#
# API service developer bootstrap: shared tools, then a Python 3.12 venv with
# runtime + dev dependencies (pytest, ruff, mypy — the same set api-pr.yml
# installs). It touches no AWS and runs no Terraform.
#
# Local development needs no AWS session (#624, ADR 0030): dev-up.sh runs the
# API's compose stack — Postgres, a local S3 server and the API — on Docker
# alone. The one AWS step is the shared dev Cognito pool, and that is
# scripts/dev-aws-seed.sh's job (once per user, with an AWS login), not this
# script's. The per-machine stack (scripts/dev-aws-setup.sh, infra/envs/dev)
# is optional and paused with AWS (docs/runbooks/aws-paused.md).
#
# The venv lives at services/api/.venv (gitignored via the root .gitignore).
# Python 3.12 matches pyproject's requires-python and the Lambda base image
# (public.ecr.aws/lambda/python:3.12); the shared base installs it via
# Homebrew's python@3.12 if missing.
#
# IDEMPOTENT: the shared base checks every tool before install, an existing
# venv is reused, and pip re-resolves the pinned requirements to a no-op.
#
# Usage:
#   ./services/api/scripts/dev-setup.sh
#   ./services/api/scripts/dev-setup.sh --check    # report only
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"

CHECK_ONLY=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) CHECK_ONLY=1 ;;
    --help|-h)
      printf 'Usage: %s [--check]\n' "$0"
      printf 'Runs shared tool setup and the API venv. Touches no AWS.\n'
      exit 0
      ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; exit 1 ;;
  esac
  shift
done

log()  { printf '\033[1;34m[api-setup]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[ ok ]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[warn]\033[0m %s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

log "checking shared developer dependencies..."
if [[ "$CHECK_ONLY" -eq 1 ]]; then
  "$REPO_ROOT/scripts/dev-setup.sh" --check
else
  "$REPO_ROOT/scripts/dev-setup.sh"
fi

VENV="$API_DIR/.venv"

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
  (cd "$API_DIR" && "$VENV/bin/pip" install --quiet -r requirements.txt -r requirements-dev.txt)
fi

ok "API service is ready."
log "    ./services/api/scripts/dev-up.sh     # compose stack: Postgres + local S3 + API, no AWS"
log "    ./services/api/scripts/dev-test.sh   # ruff + mypy + pytest, same as CI"
log "    ./scripts/dev-aws-seed.sh            # once per user, needs an AWS login: the shared dev Cognito pool + your account"
