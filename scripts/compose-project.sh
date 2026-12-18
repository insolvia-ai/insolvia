#!/usr/bin/env bash
#
# Sourced, not run. Gives each checkout its own Docker Compose project, and
# names whoever holds a port this checkout's stack needs:
#
#   . "$REPO_ROOT/scripts/compose-project.sh"
#   COMPOSE_PROJECT_NAME="$(compose_project "$REPO_ROOT" api)"
#   export COMPOSE_PROJECT_NAME
#   compose_ports_free "$COMPOSE_PROJECT_NAME" 5432 8080 || exit 1
#
# WHY. Compose names a project after the compose file's directory, so every
# worktree's services/api/docker-compose.yml was the same project, `api`. An
# `up` in one worktree silently recreated another worktree's containers from
# its own source, and tests in one worktree ran against another's API.
#
# THE NAME. The primary checkout keeps the bare name (`api`), so its volumes
# — the seeded database — carry over. A linked worktree gets `api-<worktree>`,
# with volumes of its own.
#
# THE PORTS STAY FIXED (5432, 8080, 9000, 9324, and the app's 3000), because
# Cognito, the bucket's CORS rule and the app's API URL all name them. So only
# one checkout's stack can be published at a time; compose_ports_free says
# which checkout holds a port and how to stop it, instead of letting compose
# fail with a bind error that names the port and not the cause.
#
# Bash 3.2 compatible (macOS), like the scripts that source it.

compose_project() { # $1 repo root  $2 stack name
  local git_dir common slug
  git_dir="$(cd "$1" && cd "$(git rev-parse --git-dir)" && pwd -P)"
  common="$(cd "$1" && cd "$(git rev-parse --git-common-dir)" && pwd -P)"
  if [[ "$git_dir" == "$common" ]]; then
    printf '%s' "$2"
    return 0
  fi
  slug="$(basename "$1" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9\n' '-')"
  printf '%s-%s' "$2" "$slug"
}

compose_ports_free() { # $1 this project  $2... ports
  local project="$1" port holder ok=0
  shift
  for port in "$@"; do
    holder="$(docker ps --filter "publish=$port" \
      --format '{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.project.working_dir"}}' |
      head -1)"
    if [[ -z "$holder" ]]; then
      # Not a container. Something else on the host may still hold it.
      if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
        printf '\033[1;31m[error]\033[0m port %s is in use by a process outside Docker (lsof -iTCP:%s -sTCP:LISTEN).\n' "$port" "$port" >&2
        ok=1
      fi
      continue
    fi
    [[ "${holder%%|*}" == "$project" ]] && continue
    printf '\033[1;31m[error]\033[0m port %s is held by compose project "%s" (%s).\n' "$port" "${holder%%|*}" "${holder#*|}" >&2
    printf '        Only one checkout can publish the local stack. Stop that one: docker compose -p %s down\n' "${holder%%|*}" >&2
    ok=1
  done
  return "$ok"
}
