#!/usr/bin/env bash
#
# Run the admin service's lint + format + test gate locally — the same
# commands, in the same order, as the `Admin service` job in
# .github/workflows/admin-pr.yml:
#   ruff check .  →  ruff format --check .  →  mypy  →  spec check  →  pytest
# (CI additionally builds the Lambda image; run that separately with
#  `docker build --target lambda -f services/admin/Dockerfile .` FROM THE
#  REPO ROOT when touching packaging — the context must see
#  packages/insolvia_core.)
#
# Uses the venv created by dev-setup.sh so the tool versions match the pinned
# requirements-dev.txt, not whatever is on the machine.
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
VENV="$ADMIN_DIR/.venv"

if [[ ! -x "$VENV/bin/python" ]]; then
  printf '\033[1;33m[warn]\033[0m venv missing — run ./services/admin/scripts/dev-setup.sh first.\n' >&2
  exit 1
fi
"$ADMIN_DIR/../../scripts/dev-python-venv.sh" services/admin

cd "$ADMIN_DIR"
"$VENV/bin/ruff" check .
"$VENV/bin/ruff" format --check .
"$VENV/bin/mypy"
# The committed openapi.json must match the routes (ADR 0031).
PYTHONPATH=src "$VENV/bin/python" -m insolvia_admin.openapi_doc --check
"$VENV/bin/pytest"
printf '\033[1;32m[ ok ]\033[0m lint, format, types, spec, and tests all green.\n'
