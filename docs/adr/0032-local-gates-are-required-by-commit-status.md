# ADR 0032 — E2E, integration and the agent review run locally, and `main` requires them through commit statuses

- **Status:** Accepted
- **Date:** 2026-12-23
- **Relates to:** amends [ADR 0021](0021-test-tiers-and-seed-fixtures.md): its
  four tiers stand, but integration and e2e now also gate every pull request.
  [ADR 0008](0008-testing-shape-follows-the-code-it-tests.md) still owns the
  shape of a suite. [ADR 0026](0026-auth-is-a-shared-service.md) owns the
  shared development sign-in pool these runs use.

## Decision

**Three required checks on `main` run on the developer's machine, not in CI,
and report as commit statuses:** `Local e2e`, `Local integration` and
`Agent review`. A runner posts its own result with
`scripts/github-post-status.sh`, only for a full run, from a clean tree, on a
pushed commit.

- **Each checkout has its own test stack** (`scripts/isolated-stack.sh`): one
  Docker network namespace holding the API, Postgres, S3, the app's web build
  and the browser. Nothing is published to the host, so worktrees test in
  parallel and a developer's own stack is untouched.
- **The review is an agent, read-only, against `REVIEW.md`**
  (`scripts/dev-review.sh`). An Important finding fails the check; a Nit does
  not.

## Context

AWS is paused, so there is no staging for the post-deploy suites to run
against, and nothing gated a merge on them. Running them in CI needs the
shared pool's test password as a secret in a public repository's CI, and the
review there needs an API key; the maintainer chose local runs for both. The
suites also shared fixed host ports, so two worktrees could test each other's
API without noticing. That happened: three e2e tests failed against another
checkout's containers and passed unchanged in an isolated stack.

A local stand-in for Cognito was built and rejected (#603), so a run needs the
network and the shared pool, but no AWS session.

## Consequences

- **A status is a receipt, not proof.** Anyone with write access can post one.
  That is acceptable with a single maintainer; it is not an access control,
  and a second contributor is the time to revisit it.
- **Every new commit needs the three again**, a rebase onto a moved `main`
  included, because a status names a commit. The integration tier is the long
  one, at over five minutes.
- **A pull request nobody ran the gates for cannot merge**, a docs-only one
  and a bot's included. There is no path filter: a missing status blocks,
  which is the safe direction.
- When staging returns, its post-deploy runs add what a laptop cannot answer
  (CloudFront, the deployed bundle, the API's own role). They stay out of the
  required checks, so staging's availability never blocks a merge.
