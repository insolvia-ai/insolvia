#!/usr/bin/env bash
#
# This checkout's ISOLATED test stack: the API, Postgres, S3, SQS, the app's
# web build, the marketing site and a Playwright browser in one network
# namespace, nothing published to the host (scripts/isolated-stack/compose.yml says why).
# Every worktree gets its own, so tests run in several at once while the
# fixed-port dev stack (scripts/dev-up.sh) stays free for you.
#
#   ./scripts/isolated-stack.sh up       # build both sites, start, seed (idempotent)
#   ./scripts/isolated-stack.sh status
#   ./scripts/isolated-stack.sh down     # stop it and drop its data
#   ./scripts/isolated-stack.sh compose <args>   # docker compose, this stack
#
# The tiers run against it from their own runners:
#   ./e2e/scripts/dev-test.sh                       (Playwright)
#   ./services/api/scripts/dev-test-integration.sh  (pytest over HTTP)
#
# Needs what signing in to the shared dev pool always needs, once per
# machine: ./scripts/dev-aws-seed.sh (it writes services/api/.env, the app's
# .env and ~/.config/insolvia/dev-subjects.json). No AWS session at run time.
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$SCRIPT_DIR/isolated-stack/compose.yml"
API_ENV="$REPO_ROOT/services/api/.env"
APP_ENV="$REPO_ROOT/apps/insolvia_app/.env"
MARKETING_DIR="$REPO_ROOT/apps/insolvia_marketing"

die() { printf '\033[1;31m[fail]\033[0m %s\n' "$*" >&2; exit 1; }
log() { printf '\033[1;34m[stack]\033[0m %s\n' "$*" >&2; }

. "$SCRIPT_DIR/compose-project.sh"
COMPOSE_PROJECT_NAME="$(compose_project "$REPO_ROOT" stack)"
export COMPOSE_PROJECT_NAME

# ── What the stack's services read, exported for compose to interpolate ────
read_env() { sed -n "s/^$2=//p" "$1" 2>/dev/null | tail -1; }
export INSOLVIA_SUBJECTS_FILE="${INSOLVIA_SUBJECTS_FILE:-$HOME/.config/insolvia/dev-subjects.json}"
AUTH_ISSUER_URL="$(read_env "$API_ENV" AUTH_ISSUER_URL)"
AUTH_CLIENT_ID="$(read_env "$API_ENV" AUTH_CLIENT_ID)"
AUTH_PORTAL_CLIENT_ID="$(read_env "$API_ENV" AUTH_PORTAL_CLIENT_ID)"
export AUTH_ISSUER_URL AUTH_CLIENT_ID AUTH_PORTAL_CLIENT_ID
# The browser image must match the @playwright/test the lockfile installs.
PLAYWRIGHT_VERSION="$(sed -n '/"node_modules\/@playwright\/test"/,/}/s/.*"version": "\([^"]*\)".*/\1/p' \
  "$REPO_ROOT/e2e/package-lock.json" | head -1)"
export PLAYWRIGHT_VERSION

compose() { docker compose -f "$COMPOSE_FILE" "$@"; }

preflight() {
  command -v docker >/dev/null 2>&1 || die "docker not found."
  [[ -n "$AUTH_ISSUER_URL" && -n "$AUTH_CLIENT_ID" ]] ||
    die "$API_ENV has no AUTH_ISSUER_URL / AUTH_CLIENT_ID — run ./scripts/dev-aws-seed.sh once."
  [[ -f "$INSOLVIA_SUBJECTS_FILE" ]] ||
    die "No $INSOLVIA_SUBJECTS_FILE — run ./scripts/dev-aws-seed.sh once (its Cognito half writes it)."
  # Every person seeds/dev.json names needs a Cognito account, which only
  # dev-aws-seed.sh's Cognito half (an AWS login) creates. Same selection as
  # that script: firm users and portal clients without a password.
  command -v jq >/dev/null 2>&1 || die "jq not found."
  local missing
  missing="$(jq -r --slurpfile subjects "$INSOLVIA_SUBJECTS_FILE" \
    '[(.firms[].users[], (.cases // [])[].clients[]?) | select(has("password") | not) | .email]
     | unique | map(select($subjects[0][.] | type != "string")) | .[]' "$REPO_ROOT/seeds/dev.json")"
  [[ -z "$missing" ]] ||
    die "seeds/dev.json names people with no Cognito account on this machine yet:
$(sed 's/^/         /' <<<"$missing")
       Log in to AWS (the insolvia-aws-auth skill), then run ./scripts/dev-aws-seed.sh
       — its Cognito half creates them in the shared dev pool and records them in
       $INSOLVIA_SUBJECTS_FILE."
  [[ -f "$APP_ENV" ]] || die "No $APP_ENV — run ./scripts/dev-aws-seed.sh once."
  # Its own lockfile, outside the npm workspace: a root install does not cover it.
  [[ -d "$MARKETING_DIR/node_modules" ]] ||
    die "The marketing site is not installed in this checkout — run ./apps/insolvia_marketing/scripts/dev-setup.sh once."
  [[ -n "$PLAYWRIGHT_VERSION" ]] || die "Could not read @playwright/test's version from e2e/package-lock.json."
}

case "${1:-}" in
up)
  preflight
  # The app the browser loads is THIS checkout's, built now. expo export
  # reads apps/insolvia_app/.env, so the build names the dev pool and
  # http://localhost:8080 — both right inside the stack. The marketing site
  # builds beside it: separate directories, so neither waits for the other.
  log "building the app's web export and the marketing site ($COMPOSE_PROJECT_NAME)"
  (cd "$REPO_ROOT" && npm run build --workspace apps/insolvia_app >/dev/null) &
  app_build=$!
  (cd "$MARKETING_DIR" && npm run build >/dev/null) &
  marketing_build=$!
  failed=""
  wait "$app_build" || failed+=" (npm run build --workspace apps/insolvia_app)"
  wait "$marketing_build" || failed+=" (cd apps/insolvia_marketing && npm run build)"
  [[ -z "$failed" ]] || die "a build failed — run it yourself to see why:$failed"
  log "starting $COMPOSE_PROJECT_NAME"
  compose up -d --build --wait api app marketing >&2
  # Converges: rows that exist are left alone (ADR 0021).
  log "seeding seeds/dev.json"
  compose run --rm seed >&2
  log "$COMPOSE_PROJECT_NAME is up (nothing published; reach it through the runners)"
  ;;
down)
  compose --profile runner down -v --remove-orphans
  ;;
status)
  compose ps
  ;;
compose)
  shift
  compose "$@"
  ;;
-h | --help | "")
  sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'
  ;;
*)
  die "unknown command '$1' (up, down, status, compose)"
  ;;
esac
