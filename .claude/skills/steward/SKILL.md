---
name: steward
description: Repo instructions for the /ship and /steward watch on an Insolvia pull request — which checks matter, how to reproduce them locally, and what never to do while fixing one.
---

# Watching an Insolvia PR

**AWS is paused.** Deploy and Terraform workflows are disabled; no staging or
prod check exists. Only the `*-pr.yml` jobs matter. Never re-enable a deploy
workflow or apply Terraform to make something green.

## The checks, and how to reproduce each locally

Run the same command CI runs before pushing a fix. One script covers them all:

```bash
./scripts/dev-test-unit.sh <changed files>   # only the suites those files touch
./scripts/dev-test-unit.sh --list            # which suite, which command, why
```

| Check (job name) | Area | Locally |
|---|---|---|
| API service · Admin service · MCP service · Filing worker | `services/<x>` | `services/<x>/scripts/dev-test.sh` (ruff, format, pytest; needs Docker Postgres) |
| Core package | `packages/insolvia_core` | `ruff check . && ruff format --check . && pytest` in that dir |
| App | `apps/insolvia_app` | `npm run lint/typecheck/test --workspace apps/insolvia_app`, `npx prettier --check apps/insolvia_app` |
| API client | `packages/insolvia_api_client` | same four, `--workspace @insolvia-ai/api-client` |
| Admin portal · Marketing site | `apps/insolvia_admin`, `apps/insolvia_marketing` | `npm run typecheck && npm run lint && npm test` in that dir (marketing has its own lockfile) |
| Cognito branding | `brand/`, `tool/` | `npm run tokens:check` — on drift run `npm run tokens`, never hand-edit the output |
| Form specs | `forms/` | `forms/scripts/dev-test.sh` |

A 401/404 installing `@insolvia-ai/*` means the GitHub Packages token is
missing: `export NODE_AUTH_TOKEN="$(gh auth token)"`.

## While fixing

- Fix the cause, not the check: no skipped tests, no lowered thresholds, no
  `# noqa` or `eslint-disable` to get past a lint rule.
- A design-system bug is fixed in `insolvia-ai/design-system`, not here. Report it.
- Never commit a `.env`, a secret, or real customer/case data — the repo is public.
- Changing a `*-pr.yml` job `name:` breaks the required check on `main`; report
  it instead of renaming.
