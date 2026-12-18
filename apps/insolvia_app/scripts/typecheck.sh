#!/usr/bin/env bash
#
# `npm run typecheck` — tsc, minus a stale copy of Expo's typed routes.
#
# `.expo/types/router.d.ts` is generated (and gitignored) by the dev server
# only; there is no command that writes it. CI never has one, so CI checks
# hrefs as plain strings. A worktree keeps whatever its last dev server
# wrote, and once main adds a route, every href to that route fails here and
# passes in CI. So when anything under src/app/ changed after the file was
# written — a directory's time moves on a delete too — the file goes, and
# tsc checks what CI checks. The next `dev-up.sh` writes a fresh one.
#
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

routes=.expo/types/router.d.ts
if [[ -f "$routes" && -n "$(find src/app -newer "$routes" -print -quit)" ]]; then
  rm -f "$routes"
  printf '[typecheck] dropped a stale %s (routes changed since the dev server wrote it).\n' "$routes"
fi
exec tsc -p tsconfig.json
