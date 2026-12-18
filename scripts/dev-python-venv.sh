#!/usr/bin/env bash
#
# Bring a Python service's venv in line with this checkout, or do nothing
# when it already is:
#
#   ./scripts/dev-python-venv.sh services/api
#
# Each services/<svc>/scripts/dev-setup.sh creates the venv and then calls
# this; scripts/dev-test-unit.sh, each dev-test.sh and the integration runner
# call it before every run. A fresh venv costs one pip install; an up-to-date
# one costs a hash.
#
# WHY. A worktree's venv is built once and then silently drifts:
#   - requirements.txt moves on (Flask to FastAPI, ADR 0031) and the venv
#     still has the old set, so pytest fails on an import.
#   - insolvia_core was installed as a COPY (`../../packages/insolvia_core` in
#     requirements.txt), so the services tested the core of whenever setup
#     last ran, not this checkout's. CI installs fresh every run and never
#     saw it.
# So: core is installed EDITABLE here (local dev only — the Dockerfiles and
# CI keep the plain install), and the venv records a fingerprint of the
# files it was built from. A different fingerprint re-syncs.
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SERVICE="${1:?usage: $0 services/<name>}"
SERVICE_DIR="$REPO_ROOT/$SERVICE"
VENV="$SERVICE_DIR/.venv"
STAMP="$VENV/.insolvia-sync"

[[ -x "$VENV/bin/pip" ]] || {
  printf '\033[1;31m[error]\033[0m no venv at %s/.venv — run ./%s/scripts/dev-setup.sh first.\n' "$SERVICE" "$SERVICE" >&2
  exit 1
}

# What the venv is built from: the service's pins and core's own manifest.
# Core's SOURCE is not in it — the editable install reads that live.
fingerprint="$(cd "$REPO_ROOT" && cat \
  "$SERVICE/requirements.txt" "$SERVICE/requirements-dev.txt" \
  packages/insolvia_core/pyproject.toml | shasum -a 256 | cut -d' ' -f1)"

[[ -f "$STAMP" && "$(cat "$STAMP")" == "$fingerprint" ]] && exit 0

printf '\033[1;34m[venv]\033[0m %s: syncing with this checkout (requirements or core changed)...\n' "$SERVICE"
# requirements.txt names core by a path relative to the service directory,
# so pip runs from there.
(
  cd "$SERVICE_DIR"
  "$VENV/bin/pip" install --quiet -r requirements.txt -r requirements-dev.txt
  "$VENV/bin/pip" install --quiet --no-deps -e ../../packages/insolvia_core
)
printf '%s' "$fingerprint" >"$STAMP"
printf '\033[1;32m[ ok ]\033[0m %s venv in sync.\n' "$SERVICE"
