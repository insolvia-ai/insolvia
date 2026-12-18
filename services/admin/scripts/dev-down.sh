#!/usr/bin/env bash
#
# Stop the admin service's local stack — the counterpart to dev-up.sh.
#
# This exists because killing the process that ran `docker compose up` does
# NOT reliably stop its containers: one is left holding port 8090, and the
# next `dev-up.sh` fails to bind with an error that names the port rather than
# the cause. `compose down` is the only thing that actually finishes the job.
#
# Idempotent and safe to run when nothing is up: teardown that can fail is
# teardown you stop trusting.
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"

# The credentials file dev-up.sh keeps refreshed for the container: its loop
# removes it when compose exits, but a dev-up that was SIGKILLed never got
# that far.
# shellcheck source=/dev/null
source "$REPO_ROOT/scripts/dev-aws-common.sh"
stop_container_aws_credentials admin

if ! command -v docker >/dev/null 2>&1; then
  printf '\033[1;34m[dev-down]\033[0m docker not found — nothing to stop.\n'
  exit 0
fi

. "$REPO_ROOT/scripts/compose-project.sh"
COMPOSE_PROJECT_NAME="$(compose_project "$REPO_ROOT" admin)"
export COMPOSE_PROJECT_NAME

cd "$ADMIN_DIR"
docker compose down --remove-orphans "$@"
printf '\033[1;32m[ ok ]\033[0m Admin service stack is down.\n'
