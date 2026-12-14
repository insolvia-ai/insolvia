#!/usr/bin/env bash
#
# Run the MCP server locally, against the local stack the API runs — no AWS
# session needed (ADR 0030, #624):
#
#   • the data is the API compose stack's Postgres on 127.0.0.1:5432
#     (./scripts/dev-up.sh or ./services/api/scripts/dev-up.sh starts it,
#     ./scripts/dev-aws-seed.sh loads seeds/dev.json into it);
#   • sign-in is the SHARED dev Cognito pool, the only AWS-hosted piece left.
#
# Reads services/mcp/.env, which scripts/dev-aws-seed.sh writes beside the
# API's: the pool's issuer URL, the MCP harness client ids, DATABASE_URL.
# Without it the server still starts, but auth fails closed — every call
# answers 401, so only the protocol plumbing can be poked at.
#
# Then connect an MCP client. The reference check is the MCP inspector:
#
#   npx @modelcontextprotocol/inspector
#
# and point it at http://127.0.0.1:8788/mcp (transport: streamable HTTP).
# The inspector discovers the dev pool through the server's
# protected-resource metadata and runs the OAuth flow against it — sign in
# with the dev account scripts/dev-aws-seed.sh created (password context in
# ~/.config/insolvia/dev.env). See services/mcp/README.md for the
# step-by-step, including the manual-token fallback for clients that cannot
# run the browser flow.
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MCP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
VENV="$MCP_DIR/.venv"
PORT="${MCP_PORT:-8788}"

if [[ ! -x "$VENV/bin/python" ]]; then
  printf '\033[1;33m[warn]\033[0m venv missing — run ./services/mcp/scripts/dev-setup.sh first.\n' >&2
  exit 1
fi

if [[ -f "$MCP_DIR/.env" ]]; then
  # The file is KEY=VALUE lines written by dev-aws-seed.sh — identifiers,
  # never secrets.
  set -a
  # shellcheck disable=SC1091
  source "$MCP_DIR/.env"
  set +a
else
  printf '\033[1;33m[warn]\033[0m services/mcp/.env not found — starting with auth failing closed (every call 401s).\n' >&2
  printf '\033[1;33m[warn]\033[0m run ./scripts/dev-aws-seed.sh (one AWS login) to write it.\n' >&2
fi

export INSOLVIA_ENV=local
# Required (ADR 0030): the machine's one Postgres, from the API stack
# (./services/api/scripts/dev-up.sh). A .env value wins.
export DATABASE_URL="${DATABASE_URL:-postgresql://insolvia:insolvia@127.0.0.1:5432/insolvia}"
export MCP_RESOURCE_URL="http://127.0.0.1:${PORT}/mcp"

cd "$MCP_DIR"
exec "$VENV/bin/python" -m uvicorn \
  --host 127.0.0.1 --port "$PORT" \
  --app-dir src \
  insolvia_mcp.entrypoints.development_server:app
