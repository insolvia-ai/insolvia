#!/usr/bin/env bash
#
# Record a LOCAL run's result on GitHub as a commit status, so a check that
# runs on this machine can still be a required check on `main`:
#
#   ./scripts/github-post-status.sh "Local e2e" pending "running"
#   ./scripts/github-post-status.sh "Local e2e" success "14 passed"
#
# The e2e and integration runners and the agent review call it; nothing
# else should. The maintainer decided these tiers run locally, not in CI
# (they sign in to the shared dev Cognito pool, and CI holds no such secret),
# and a status from this machine is how the ruleset learns they ran.
#
# IT POSTS ONLY WHAT IS TRUE OF A COMMIT:
#   - HEAD, by its SHA — a status names a commit, never a branch.
#   - Only from a clean tree. A run over uncommitted edits proved nothing
#     about HEAD, so it is reported and NOT posted.
#   - The commit must be on GitHub (pushed); otherwise GitHub refuses, and
#     this says to push and re-run.
# A failed post never fails the caller: the test result is the caller's exit
# code, this is only its receipt.
#
set -uo pipefail

context="${1:?usage: $0 <context> <pending|success|failure|error> [description]}"
state="${2:?usage: $0 <context> <pending|success|failure|error> [description]}"
description="${3:-}"

warn() { printf '\033[1;33m[status]\033[0m %s\n' "$*" >&2; }
ok() { printf '\033[1;32m[status]\033[0m %s\n' "$*" >&2; }

case "$state" in pending | success | failure | error) ;; *)
  warn "unknown state '$state' — nothing posted."
  exit 0
  ;;
esac

if [[ -n "$(git status --porcelain --untracked-files=no 2>/dev/null)" ]]; then
  warn "uncommitted changes — \"$context: $state\" describes no commit, so it was not posted. Commit, then re-run."
  exit 0
fi
command -v gh >/dev/null 2>&1 || { warn "gh not found — \"$context\" not posted."; exit 0; }

sha="$(git rev-parse HEAD)"
# GitHub caps a description at 140 characters.
if gh api --silent "repos/{owner}/{repo}/statuses/$sha" \
  -f state="$state" -f context="$context" -f description="${description:0:140}" 2>/dev/null; then
  ok "$context: $state on ${sha:0:8}"
else
  warn "GitHub refused \"$context: $state\" on ${sha:0:8} — is the commit pushed? Push, then re-run."
fi
exit 0
