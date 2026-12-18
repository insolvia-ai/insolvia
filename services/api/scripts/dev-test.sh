#!/usr/bin/env bash
#
# Run the API's lint + format + test gate locally — the same commands, in the
# same order, as the `API service` job in .github/workflows/api-pr.yml:
#   ruff check .  →  ruff format --check .  →  mypy  →  spec check  →  pytest
# (CI additionally builds the Lambda image; run that separately with
#  `docker build --target lambda -f services/api/Dockerfile .` FROM THE REPO
#  ROOT when touching packaging — the context must see packages/insolvia_core.)
#
# Uses the venv created by dev-setup.sh so the tool versions match the pinned
# requirements-dev.txt, not whatever is on the machine.
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
VENV="$API_DIR/.venv"

if [[ ! -x "$VENV/bin/python" ]]; then
  printf '\033[1;33m[warn]\033[0m venv missing — run ./services/api/scripts/dev-setup.sh first.\n' >&2
  exit 1
fi
"$API_DIR/../../scripts/dev-python-venv.sh" services/api

cd "$API_DIR"
"$VENV/bin/ruff" check .
"$VENV/bin/ruff" format --check .
"$VENV/bin/mypy"
# The committed openapi.json must match the routes (ADR 0031). Stale? Run
# `.venv/bin/python -m insolvia_api.openapi_doc` here and commit the diff.
PYTHONPATH=src "$VENV/bin/python" -m insolvia_api.openapi_doc --check
"$VENV/bin/pytest"
printf '\033[1;32m[ ok ]\033[0m lint, format, types, spec and tests all green.\n'
