# Developer / CI toolchain scripts

Idempotent bootstrap scripts that install the tools needed to build and test
this monorepo. Safe to re-run: every tool is checked before install, so an
already-installed dependency is never reinstalled. **Homebrew is the installer
on both macOS and Linux.**

Two layers — a shared base plus thin per-package scripts:

| Script | Scope | Does |
|---|---|---|
| `scripts/dev-setup.sh` | Shared base (all packages) | Terraform, tflint, AWS CLI, jq, Node.js (>= 24), Watchman, Python 3.12 (+ Docker check), **the root npm workspace** (the pre-commit hook runs `prettier`/`eslint` from it), **and the agent skills in `.agents/skills/`** — installed from `skills-lock.json`, not committed (see below) |
| `scripts/dev-skills.sh` | Agent skills (all checkouts, **worktrees included**) | Makes the skills in `skills-lock.json` present in THIS checkout — both halves: the files under `.agents/skills/` and the `.claude/skills/<name>` symlinks that are what actually make an agent see them. In a **git worktree** it symlinks them from the primary checkout (offline, instant, and it leaves `skills-lock.json` alone); elsewhere, or when the primary has nothing to link, it installs from the network. `--link` never touches the network, `--install` forces a fresh install, `--check` reports. Every mode but `--check` also deletes skills the lock no longer lists, so removing an entry uninstalls it everywhere. Called by `dev-setup.sh` and by the `SessionStart` hook, so a new worktree repairs itself |
| `scripts/dev-env-files.sh` | Per-machine `.env` files (**worktrees**) | Makes the four gitignored env files `dev-aws-setup.sh` writes (`services/{api,admin,mcp}/.env`, `apps/insolvia_app/.env`) present in THIS checkout. In a **git worktree** it symlinks them from the primary checkout — a link, not a copy, so a re-provision in the primary is seen at once; in the primary it only reports. The list is read from the anchored `/<path>/.env` lines in `.gitignore`, which is where a new one is declared. `--link` (default) also hands the primary any file only this worktree has (moved there, linked back) and relinks a real file identical to the primary's; one that differs is left and reported. `--check` reports. Run by the `SessionStart` hook, so a new worktree repairs itself |
| `scripts/dev-up.sh` | Whole system | Brings the API, mailer, app and marketing site up together in one terminal by delegating to each area's own `dev-up.sh` (the mailer's from a sibling insolvia-services checkout — skipped, with the API recording mail in memory, when there is none); prefixed logs, and one Ctrl-C that runs every `dev-down.sh`. Takes no arguments — to run one part, run that part's own script |
| `scripts/dev-down.sh` | Whole system | Stops everything `dev-up.sh` starts — containers included — for when Ctrl-C never got the chance: a closed terminal or a killed process. Stops **this checkout's** stacks only — each checkout has its own compose project (`compose-project.sh`); the ports stay machine-global, so a stack from another checkout is stopped with the `docker compose -p <name> down` its port check names. Delegates to each area's `dev-down.sh`; idempotent, and also what `dev-up.sh`'s own Ctrl-C trap runs |
| `scripts/github-packages-auth.sh` | Shared base (npm consumers) | Ensures a `read:packages` token is available as `NODE_AUTH_TOKEN` so `npm ci` can install `@insolvia-ai/design-system` from GitHub Packages. Reuses the current `gh` token when it already can; only starts `gh auth refresh` (a browser login) when there is a terminal to finish it in |
| `scripts/dev-aws-setup.sh` | Per-machine AWS layer | Provisions this machine's isolated dev resources (`infra/envs/dev`: case store, queues, …) — sign-in is the one shared dev pool, insolvia-services' (style included), read through SSM (ADR 0026) — and wires `services/api/.env` **and `apps/insolvia_app/.env`** at them; `--check` verifies |
| `scripts/dev-test-unit.sh` | Unit tier (whole repo) | Runs every **unit** suite — pytest per Python unit (preceded by the same `ruff check .` / `ruff format --check .` its `*-pr.yml` job runs, with the venv's ruff checked against the CI pin — the only local ruff gate there is), Jest/Vitest per JS one, the forms checker, the plain-bash test of `.github/scripts/release-diff-base.sh` (the rule that picks which staging legs a release deploys) — or only the suites a set of files can break (`--list` shows the mapping). **What the pre-push hook runs** (`.pre-commit-config.yaml`); with no arguments it is the "did I break anything anywhere" question before a PR. Unit means unit: nothing it runs needs AWS, a server, a secret or the network. An affected area whose venv is missing FAILS naming its setup script rather than skipping — a hook that skips passes on exactly the machine that was never set up |
| `scripts/dev-fixture.sh` | Seed fixtures (shared bucket) | `publish v1` copies a committed fixture version ([`seeds/fixtures/v1/`](../seeds/fixtures/v1/)) into the account's shared fixture bucket, idempotently by digest; `capture v2 <case-id> <handle>` writes a NEW version out of **this machine's** dev stack (and refuses any other source — that is what keeps every fixture synthetic). Curating a fixture is a human act, so neither runs in CI: the seed role reads the bucket and never writes it |
| `scripts/dev-aws-seed.sh` | Local stack + shared dev pool | Makes this machine signable-in **and** seeded, in two halves. **The Cognito half needs an AWS login, once per user** (#624): it reads the shared pool's public ids from SSM (`/insolvia/dev/auth/*`) into `services/api/.env`, `services/mcp/.env` and `apps/insolvia_app/.env`, creates the fixture's people in `insolvia-dev-users` if missing — there is **no sign-up screen** on any pool (`allow_admin_create_user_only`), so this is the only way to get an account; the password comes from `~/.config/insolvia/dev.env`, `DEV_USER_PASSWORD`, or a no-echo prompt that offers to write that file — and records each person's Cognito `sub` in `~/.config/insolvia/dev-subjects.json`. **The data half needs no AWS**: the seeder's `--local` load puts [`seeds/dev.json`](../seeds/dev.json) into the local Postgres (a firm with your account as its **admin**, and the fixture cases) and the sample documents from the committed `seeds/fixtures/<version>/` into the local S3 server — so it needs `dev-up.sh` running. Later runs skip the Cognito half unless the fixture names someone new or you pass `--refresh`. Without the firm a signed-in developer resolves to no firm and every route behind `current_accessor()` answers **403** (`no_active_firm_user`). `--check` verifies both halves |
| `scripts/dev-aws-destroy.sh` | Per-machine AWS layer | `terraform destroy` of this machine's dev resources + unwinds both `.env` files; the machine id is retained |
| `scripts/dev-aws-destroy-orphan.sh` | Per-machine AWS layer | `terraform destroy` of a **previous** machine-id's leftovers — `<short-id>` from the orphaned resource names; finds that id's own state key in the bucket, destroys everything the state tracks, then deletes the state object |
| `scripts/dev-aws-common.sh` | Per-machine AWS layer (sourced) | Machine-UUID identity, per-machine state key, the `aws configure export-credentials` helper shared by the four scripts above, and the refreshed container credentials the API's and admin service's `dev-up.sh` hand their compose stacks (see **Credentials** below) |
| `scripts/bootstrap-ecr-images.sh` | One-time env bootstrap | Seeds the ECR image(s) an environment's Image-package Lambdas need before Terraform can create them (the first-apply deadlock documented in `infra/modules/*/main.tf`); `<env> [api\|admin\|jobs\|marketing\|mcp\|filing …] [--dispatch] [--yes]`. Not the mailer, whose bootstrap is insolvia-services' |
| `scripts/fetch-brand-fonts.sh` | Brand assets | Re-downloads the self-hosted brand faces into `apps/insolvia_app/public/fonts` — latin-subset `.woff2` for the families declared in [`brand/fonts.json`](../brand/fonts.json). **Not a build step**: the files are committed, because a build that fetches a font from a third party is a build that breaks when they do, and the app is self-hosting them precisely so a signed-in firm's page views do not reach one. Run it when a family or weight in that file changes, then `npm run tokens`. Licences ship alongside in `public/fonts/OFL.txt` — add a family here, add it there. |
| `scripts/render-brand-marks.sh` | Brand assets | Re-cuts the **wordmark and the app icon** out of the display face — `brand/wordmark.svg`, `brand/icon.svg`, `favicon.ico` and the PWA icon set. **Not a build step**, same bargain as the fonts above: the outputs are committed, because a build that re-cuts type is a build whose logo changes when an upstream font ships a revision. Run it when `brand/fonts.json`'s `heading` family changes, when either mark's letters or the icon geometry change, or when a brand **colour** changes (the rasters bake theirs in — `npm run tokens:check` says so when it notices). Then `npm run tokens` to colour the SVGs per consumer. It builds its own throwaway venv under `.cache/`: cutting type needs a shaping engine and a rasteriser, so this is the one script here that is not stdlib-only. |
| `scripts/dev-review.sh` | Agent review gate (whole repo, **local**) | Reviews the committed branch — HEAD against its merge-base with `origin/main`, or the ref you pass for a stacked branch — with Claude Code headless (`claude -p` with only Read/Grep/Glob — no Bash, since even `git diff --output` writes — and local settings not loaded; the script hands it the diff as a file) against [`REVIEW.md`](../REVIEW.md) and the `CLAUDE.md` files, prints the findings and keeps them in `.review/<sha>.{md,json}` (gitignored), and posts the required **`Agent review`** status on HEAD through `github-post-status.sh`: `pending` at start, `success` with no Important finding, `failure` with the count, `error` if the review did not finish. Refuses a dirty tree; push first so the status can post. `REVIEW_MODEL` picks the model (default `opus`). Exit 0 clean / 1 Important / 2 failed |
| `scripts/update-ruleset.sh` | Repo protection | Adds/removes a required status check on the `protect-main` ruleset — `show`, `add "<name>"`, `remove "<name>"`. Read-modify-write, because the ruleset `PUT` replaces whatever array you send it. See the `insolvia-branch-protection` skill. |
| `scripts/staging-github-set-secrets.sh` | Staging E2E setup (one-time) | Sets `E2E_TEST_USER_PASSWORD` as an **`insolvia-staging` environment** secret (narrower than `AWS_ROLE_ARN`, which is repo-level — the seed role's trust policy only accepts tokens minted for that environment, so a repo-level secret would be a value no job could use), read from the environment or a no-echo prompt and piped on stdin. **The only secret staging's test data needs** — the addresses are in [`seeds/staging.json`](../seeds/staging.json) and the accounts are created by the seed step in `app-staging.yml`, so adding a test user comes nowhere near this script. Re-running rotates, and the next deploy converges every seeded account onto the new value. `--check`, `--yes`. |
| `scripts/compose-project.sh` | Sourced helper (**worktrees**) | Each checkout's own Docker Compose project: `api` / `admin` in the primary checkout (its volumes carry over), `api-<worktree>` / `admin-<worktree>` in a linked worktree, so one worktree's `up` never recreates another's containers. `compose_ports_free` refuses to start when another checkout's project holds a fixed port, naming it and the `docker compose -p <name> down` that frees it. Used by the API's and admin service's `dev-up.sh`/`dev-down.sh` and `dev-test-unit.sh` |
| `scripts/dev-python-venv.sh` | Python venvs (**worktrees**) | `services/<svc>` — brings that service's venv in line with this checkout: re-installs when its `requirements*.txt` or core's `pyproject.toml` changed (a fingerprint in `.venv/.insolvia-sync`), and installs `packages/insolvia_core` **editable**, so the services test this checkout's core rather than a copy from the last setup. A no-op in milliseconds when in sync. Called by each service's `dev-setup.sh` and `dev-test.sh`, `dev-test-unit.sh` and the integration runner |
| `scripts/isolated-stack.sh` | Isolated test stack (**worktrees**) | This checkout's own test environment: the API, Postgres, S3, SQS, the app's web build (served as the SPA), the marketing site and the Playwright browser in one Docker network namespace, **nothing published to the host**, data in tmpfs, seeded from [`seeds/dev.json`](../seeds/dev.json) by the same loader `dev-aws-seed.sh` uses. Every worktree runs its own at once, and the fixed-port `dev-up.sh` stack stays yours. `up` (builds both sites, starts, seeds; idempotent), `down` (drops the data), `status`, `compose <args>`. The e2e and integration runners use it by default; it runs no suite itself. Needs `dev-aws-seed.sh` once per machine (the pool ids and the people's Cognito subjects), and `apps/insolvia_marketing/scripts/dev-setup.sh` once per checkout |
| `scripts/github-post-status.sh` | GitHub commit statuses | `<context> <pending\|success\|failure\|error> [description]` — records a LOCAL run on HEAD as a commit status, so a check that runs on this machine can be required on `main` (`Local e2e`, `Local integration`, `Agent review`). Posts only from a clean tree and only for a pushed commit; a failed post never fails the caller |
| `scripts/services-checkout.sh` | Sourced helper | Prints where this machine's insolvia-services checkout is (`$INSOLVIA_SERVICES_DIR`, else a sibling of the primary checkout), or nothing. `dev-up.sh`/`dev-down.sh` use it to find the mailer |
| *(moved)* `apply-ci-trust.sh`, `apply-account-access.sh` | Human-gated IAM applies | **In [insolvia-services](https://github.com/insolvia-ai/insolvia-services/blob/main/scripts/apply-ci-trust.sh) now**, with the roots they apply. Run them from that checkout. When a deploy here fails on an IAM `AccessDenied`, the `insolvia-deploy-role-permissions` skill says what to change there |
| `scripts/migrate-state-bucket.sh` | One-time, human (historical — the `shared`/`ci-trust`/`account-access` roots and `apply-ci-trust.sh` it names now live in insolvia-services) | Copies Terraform state from the old `insolvia-terraform-state` bucket to `insolvia-shared-terraform-state-us-east-1` (the naming refactor's one non-conforming bucket). **Copies and verifies key-for-key; never deletes the source** — losing state does not lose data, it loses the ability to destroy what the state described. `--check` diffs the two buckets and changes nothing. Prints the exact follow-up order, including the two GitHub secrets that must move to the renamed role ARNs or every deploy fails at `configure-aws-credentials`. |
| `scripts/rename-teardown-ecr.sh` | One-time, account-wide (historical — `shared` is in insolvia-services now) | Empties the four pre-rename container repositories so the `shared` apply can destroy them (`aws_ecr_repository` has no `force_delete`, so the apply otherwise dies mid-flight on `RepositoryNotEmptyException` with `shared` half-applied). **Runs BEFORE the shared apply**, and is account-wide rather than per-env — which is why it was not part of `rename-teardown.sh` (deleted with #626, in git history): emptying these for "staging" would pull the images prod's Lambdas depend on. Opens the outage window; after it, rollback needs a rebuild. `--check`, `--yes`. |
| `scripts/ingest-ust-data.py` | Regulatory registry (means test) | Ingests one UST means-testing dataset release — Census medians (`medians`), IRS National Standards (`national`), IRS Local Standards (`local`) — from justice.gov's per-period XLSX files into `services/api/src/insolvia_api/regulatory/ust/`. Stdlib-only; the written release directory's **diff is the review surface** (effective-dating.md, "The refresh process"). `local` needs `--msa-file` with the hand-curated MSA county lists from the UST's region HTML pages. |
| `scripts/check-ust-data.py` | Regulatory registry (means test) | The scheduled freshness tripwire: compares the UST's current means-testing period (file digests) against the committed registry, and watches the § 104 dollar-amount horizon. Run weekly by `regulatory-refresh.yml`, which opens a GitHub issue on failure so the alert reaches a human; runnable locally any time. Exit 0 current · 1 stale · 2 cannot verify. |
| `apps/insolvia_marketing/scripts/dev-setup.sh` | Marketing site | Shared base → packages auth → `npm ci`; `dev-up.sh` runs the dev server |
| `apps/insolvia_admin/scripts/dev-setup.sh` | Admin portal | Same shape as marketing (own lockfile, packages auth → `npm ci`); `dev-up.sh` runs Vite on the pinned port 3100 |
| `apps/insolvia_app/scripts/dev-setup.sh` | Expo app | Shared base → npm workspace install at the repo root; `dev-up.sh` starts the Expo dev server |
| `services/admin/scripts/dev-setup.sh` | Admin service | Shared base → venv + pinned deps; `dev-up.sh` runs the compose stack on 8090 (in-memory without `services/admin/.env`), `dev-test.sh` runs ruff + mypy + pytest exactly as CI does |
| `forms/scripts/dev-test.sh` | Form field specs | Validates `forms/specs/*.json` against the AcroForm dumps in `forms/acroform/` — structure, entity vocabulary, full coverage of every fillable widget in the official PDFs. Stdlib-only Python, no venv and no setup script; exactly what `forms-pr.yml` runs. See [`forms/README.md`](../forms/README.md) |
| `services/api/scripts/dev-filing-vault-proof.sh` | Prove the filing-credential vault's guardrail on the local stack, no AWS (ADR 0024, ported to ADR 0030) | With fake values only, the API's stores connecting as the `api` database role and the worker's as `filing`: enrols under the development key, shows Postgres refusing the `api` role the sealed columns, opens as `filing` through `insolvia_core`'s logged open, shows a wrong encryption context refused, revokes, and shows the next open fail; and guardrail 2 — enrolment refused before the authorization is signed, and withdrawal destroying the credential so the worker's next open fails. The KMS key policy it used to show has no local equivalent (its header says so). Needs local Postgres (`services/api/scripts/dev-up.sh`) and the API venv. Prints outcomes, never a value |
| `services/filing/scripts/dev-setup.sh` | Filing worker (ADR 0024 PR 7) | Shared base → venv at `services/filing/.venv` + pinned deps, **no AWS**; `dev-test.sh` runs ruff + mypy + pytest exactly as CI (the fake CM/ECF in-process on 127.0.0.1); `dev-up.sh` runs the fake court and the worker polling the API stack's local SQS server (ElasticMQ) as the `filing` database role, with no AWS session and no `.env` — start `services/api/scripts/dev-up.sh` first (`--fault <mode>` for a fault mode) |
| `services/filing/scripts/dev-filing-proof.sh` | Prove the filing worker (ADR 0024 PR 7) on the local stack, no AWS | With fake values only, the API's half as the `api` database role, assembly as `worker`, and the worker's own composition as `filing`, against local Postgres, the local S3 server and the in-process fake: the API unit tier's reference case approved and filed end to end — exactly one ids-only message, exactly one submission; the same job redelivered (no-op) and a crash right after the final submit (`outcome_unknown`) never submit again; every fault mode ends `handed_back` or `outcome_unknown` with a reason; a hand-back resolved both ways; and the worker's stores refused a login delete and a tax-id write. The deployed role's S3-prefix and case-key limits have no local equivalent. Destroys the fake login; leaves one case per scenario under the fake firm. Needs `services/api/scripts/dev-up.sh` running (Postgres and S3) and the filing venv |
| `services/api/scripts/dev-test-integration.sh` | API integration tier, local | Runs `services/api/tests/integration` — the RUNNING API over HTTP, signed in by SRP as the people [`seeds/dev.json`](../seeds/dev.json) names — in this checkout's isolated stack (`isolated-stack.sh`) by default, or with `--dev-stack` against `http://localhost:8080`. A full run on a clean, pushed commit posts `Local integration`. Needs `scripts/dev-aws-seed.sh` done; the password comes from `E2E_TEST_USER_PASSWORD` or `~/.config/insolvia/dev.env`; no AWS credentials are used. `api-staging.yml` runs the same tier against staging after every deploy. A bare `pytest` in that service is the unit tier only |
| `e2e/scripts/dev-test.sh` | E2E, local | Runs both Playwright projects (`flows`, signed in; `smoke`, no credentials) in this checkout's isolated stack (`isolated-stack.sh`) by default — `--dev-stack` or `--headed` aim at `scripts/dev-up.sh`'s `http://localhost:3000` / `:8080` instead — signing in to the shared dev Cognito pool. A full run on a clean, pushed commit posts `Local e2e`. Needs `scripts/dev-aws-seed.sh` done; the password comes from `E2E_TEST_USER_PASSWORD` if exported, else `~/.config/insolvia/dev.env` — no committed default, the repo is public. The address comes from [`seeds/dev.json`](../seeds/dev.json). `--headed` to watch it, `--project smoke` for the unauthenticated half. The staging run in `app-staging.yml` stays authoritative; `app-prod.yml` runs `smoke` alone against production |
| `services/api/scripts/dev-setup.sh` | API service | Shared base → Python 3.12 venv at `services/api/.venv` + pinned deps → then stops — **no AWS, no Terraform** (`--check` reports only); the one AWS step is `scripts/dev-aws-seed.sh`'s Cognito half; `dev-up.sh` runs the compose stack — Postgres, a local S3 server and the API — with **no AWS session** (#624); `dev-test.sh` runs ruff + mypy + pytest exactly as CI does |

`packages/insolvia_api_client` has no scripts, deliberately: it is an npm
workspace member with no setup beyond the root `npm ci` the app's script
already performs, so a script there would be a second name for the same
command.

Every `dev-setup.sh` takes `--check` to report status without installing
anything; per-package scripts pass it through to the shared base.

## The agent skills are installed, not committed

`.agents/skills/` and the symlinks in `.claude/skills/` are **gitignored**, so a
fresh clone has none of them until `scripts/dev-setup.sh` runs. The tracked file
is `skills-lock.json` — the manifest of which skills come from which source —
and the installer is [`skills`](https://github.com/vercel-labs/skills), run via
`npx` (no global install; Node is the only requirement).

They were committed once: 131 files of third-party documentation in the tree,
carried through reviews as if we owned it. The lock is the part worth tracking.

**A git worktree is a fresh clone for this purpose.** It checks out tracked
files, and both halves of an install are ignored — so a worktree gets the four
tracked `insolvia-*` skills and none of the rest. Nothing errors; the skills are
simply not in the agent's list, which is a quiet way to lose
`design-system-catalogue`, the skill whose whole job is stopping a screen from
hand-rolling a component the design system already ships. `dev-skills.sh` is
what closes that: it symlinks each skill from the primary checkout rather than
re-fetching 27 of them, and the `SessionStart` hook runs it, so a worktree
repairs itself at the start of the first session in it. To do it by hand:

```bash
./scripts/dev-skills.sh --link
```

**The per-machine `.env` files are lost the same way**, and repaired the same
way. `dev-aws-setup.sh` writes this machine's dev-AWS wiring into four
gitignored files (`services/{api,admin,mcp}/.env`, `apps/insolvia_app/.env`),
and a worktree starts with none of them. The failure is quieter than the
skills one: the app's dev server boots with no Cognito domain and shows
"Sign-in is not configured", and `dev-up.sh` refuses to start the API. The
same `SessionStart` hook runs `dev-env-files.sh --link`, which symlinks each
file from the primary checkout — a link, not a copy, so a re-provision there
is seen here at once. It also works the other way: `dev-aws-seed.sh` and
`dev-aws-setup.sh` run it before and after they write, and write *through*
the links, so provisioning from a worktree lands in the primary checkout,
where every later worktree finds it. (Before this, a seed run in a worktree
left the files there alone, and the next worktree's API answered every
request 401 "not configured".) `dev-aws-seed.sh` also syncs the API venv
first (`dev-python-venv.sh`), so a long-lived worktree's venv cannot lag
the source. By hand:

```bash
./scripts/dev-env-files.sh --link
```

Three things to know:

- **The layout matters.** dev-setup installs with
  `--agent universal --agent claude-code`, which puts the real directory at
  `.agents/skills/<name>/` and symlinks `.claude/skills/<name>` to it. Targeting
  claude-code alone *copies* into `.claude/skills/` and creates no `.agents/`
  tree — which every path in `CLAUDE.md` and the ADRs would then miss.
- **It can leave `skills-lock.json` dirty.** `skills add` takes each source at
  its current HEAD; the CLI has no command that restores the exact hashes the
  lock records. So the step is reproducible in *which* skills you get, not in
  their content, and a changed lock means an upstream skill moved. Read that
  diff rather than discarding it.
- **Both halves count as "installed".** `.agents/skills/<name>` holds the files;
  `.claude/skills/<name>` is the symlink an agent actually reads. Checking only
  the first is how a worktree reports itself set up while loading not one skill,
  so `dev-skills.sh --check` tests both.

To add one, install it and commit the resulting lock change:

```bash
npx skills add <owner/repo> --skill <name> --agent universal --agent claude-code -y
```

To remove one, delete its entry from `skills-lock.json` (and its
`.claude/skills/<name>` line in `.gitignore`, for a skill listed there by name) and
commit. Every `dev-skills.sh` run except `--check` then deletes anything on
disk the lock no longer lists, so the uninstall reaches each machine at its
next session rather than living in the lock alone; `--check` names the
leftovers without touching them.

Root [`CLAUDE.md`](../CLAUDE.md) carries the applicability table — which of the
installed skills this repo actually follows, and which it deliberately ignores.

## Where a script goes, and what it is called

Two rules, written down because both were guessed at once and got it wrong.

**Location — who owns the thing it acts on.** This directory provisions
*environments and the repo*; an area's own `scripts/` builds, runs or tests
*that area*. Nothing here runs any area's test suite, which is why the
Playwright runner is `e2e/scripts/dev-test.sh` while the two scripts that
provision staging for it are here. The test is not "is this about e2e?" but
"does this act on the e2e package, or on an environment?"

**Name — for what it acts on, never for who needs it.** These two were once
`e2e-create-test-user.sh` and `e2e-set-secrets.sh`, named after their consumer,
which read as though they had been left in the wrong directory. That is the
whole rule, and it is the only part of it that is absolute.

The optional parts are an **environment** and a **system** token, in the order
`<environment>-<system>-<verb>`. Include one when it disambiguates and leave it
out when it does not — this directory is not on a single mechanical scheme and
should not be forced onto one. `github-packages-auth.sh` and
`staging-github-set-secrets.sh` both earn their `github`, because "packages"
could be npm's and "secrets" could be AWS Secrets Manager's, and in this repo
both of those are real. `update-ruleset.sh` needs no such token: GitHub is the
only thing here with rulesets. `dev-up.sh` names no system because it runs all
of them, and `apply-ci-trust.sh` (insolvia-services' now) reads
`<verb>-<environment>` because the environment *is* the object. A token that resolves no ambiguity is noise, and a
scheme applied for its own sake produces `github-update-ruleset.sh`.

`dev-aws-*` is a step stronger than the scheme: those scripts share
`dev-aws-common.sh` (machine-id identity, the per-machine state key, the
credential export), so the prefix marks family membership, not just a target.
A script that does not source it should not borrow the prefix —
`bootstrap-ecr-images.sh` deliberately re-implements the credential dance for a
non-per-machine target, and says so where it does it.

## Targets (both use Homebrew)

- **macOS** (developer machines) — `brew` runs as your normal user. Docker
  Desktop and Homebrew itself are the only interactive/GUI steps.
- **Linux** (cloud sandbox / CI) — Homebrew **refuses to run as root**, and
  these environments are root, so the script installs Homebrew into the default
  prefix `/home/linuxbrew/.linuxbrew` **owned by the non-root `ubuntu` user**
  and runs every `brew` call as that user via `sudo -u ubuntu`. The prefix
  `bin` is put on `PATH` for the current run and for future shells via
  `/etc/profile.d/homebrew.sh`, so root and CI agents can execute the tools.

Notes:
- **Terraform** and **tflint** are not in homebrew-core; the scripts install
  them from taps (`hashicorp/tap/terraform`, `terraform-linters/tap/tflint`) on
  every platform.
- **Watchman** is what Metro (the Expo/React Native bundler) uses to watch the
  source tree. Without it Metro falls back to Node's own recursive `fs`
  watching, which is slower and runs into the macOS open-file limit on a tree
  this size.
- **Expo itself is not a global tool.** It is an npm dependency of
  `apps/insolvia_app`, run through `npx expo` / that app's own scripts, so the
  version is pinned by the committed lockfile rather than by whatever a machine
  installed globally. Nothing to set up here beyond Node.
- **Xcode and CocoaPods are deliberately NOT installed.** The app is a web SPA
  today and nothing in this repo compiles native code. Mobile is deferred, not
  abandoned: `apps/insolvia_app/{ios,android}` are generated by `expo prebuild`
  (gitignored — see `.gitignore`), and that step is what re-introduces the
  native toolchain. Add it back to `dev-setup.sh` when the first prebuild
  lands, not before.
- **Python 3.12** matches `services/api` (pyproject `requires-python` and the
  `public.ecr.aws/lambda/python:3.12` base image); the venv itself is created
  by the service's script, not the shared base.

## Usage

```bash
# From the repo root — complete per-package setup in dependency order:
./services/api/scripts/dev-setup.sh
./apps/insolvia_marketing/scripts/dev-setup.sh

# Check every layer without installing anything:
./apps/insolvia_marketing/scripts/dev-setup.sh --check

# The shared package-neutral layer remains directly runnable:
./scripts/dev-setup.sh
```

On Linux, if `brew`/its tools aren't on your `PATH` in a fresh non-login shell:

```bash
eval "$(/home/linuxbrew/.linuxbrew/bin/brew shellenv)"
```

## GitHub Packages auth (`@insolvia-ai/design-system`)

`apps/insolvia_marketing` depends on `@insolvia-ai/design-system` published to
`npm.pkg.github.com`. Its committed `.npmrc` reads the token from
`${NODE_AUTH_TOKEN}`, and GitHub Packages requires a token with the
**`read:packages`** scope (classic PAT) / **Packages: Read-only** permission
(fine-grained PAT) for *every* read — even though the package is public. The
default `GH_TOKEN` in CI/sandboxes does not have it, so `npm ci` fails with a
401/403.

`scripts/github-packages-auth.sh` resolves this idempotently:

```bash
# CI / sandbox: provide a read:packages PAT, then the script picks it up:
export GITHUB_PACKAGES_TOKEN=<pat-with-read:packages>
eval "$(./scripts/github-packages-auth.sh --export)"   # sets NODE_AUTH_TOKEN

# Developer machine with gh: adds the scope to your existing login:
./scripts/github-packages-auth.sh                       # runs `gh auth refresh -s read:packages`

# Verify only (no changes):
./scripts/github-packages-auth.sh --check
```

The script never writes a token into a committed file — the repo is public,
and the `.npmrc` uses the `${NODE_AUTH_TOKEN}` env indirection. The only
non-scriptable step is creating a token with the scope in the first place (a
GitHub UI / `gh` action); the script does everything after that.

## Running the whole system (`scripts/dev-up.sh`)

```bash
./scripts/dev-up.sh     # api + admin + mailer* + app + admin portal + marketing.
                        # Ctrl-C stops it all.
```

That is the whole interface — it takes no arguments. To run one part, run that
part's own script instead; there is no reason for this one to grow a flag that
duplicates them.

| Service | URL | Up | Down |
|---|---|---|---|
| app | <http://localhost:3000> | `apps/insolvia_app/scripts/dev-up.sh` | `…/dev-down.sh` |
| api | <http://127.0.0.1:8080/health> | `services/api/scripts/dev-up.sh` | `…/dev-down.sh` |
| admin api | <http://127.0.0.1:8090/health> | `services/admin/scripts/dev-up.sh` | `…/dev-down.sh` |
| admin portal | <http://localhost:3100> | `apps/insolvia_admin/scripts/dev-up.sh` | `…/dev-down.sh` |
| marketing | <http://localhost:5173> | `apps/insolvia_marketing/scripts/dev-up.sh` | `…/dev-down.sh` |
| mailer* | <http://127.0.0.1:8026> (Mailpit <http://127.0.0.1:8025>) | `../insolvia-services/services/mailer/scripts/dev-up.sh` | `…/dev-down.sh` |

\* The mailer lives in
[`insolvia-ai/insolvia-services`](https://github.com/insolvia-ai/insolvia-services).
`dev-up.sh` runs it from a sibling checkout of that repo (or
`$INSOLVIA_SERVICES_DIR`; `scripts/services-checkout.sh` owns the lookup) and
skips it with a warning when there is none — the API then records mail in
memory, as it does whenever `MAILER_API_URL` is unset. Clone it next to this
repo to see real mail in Mailpit.

The portal's port matters the same way the app's does: the dev Google OAuth
client registers `http://localhost:3100` as an exact origin, which is why its
`dev-up.sh` runs Vite with `--strictPort` rather than letting it drift. Its
sign-in needs no local account — staff use their own `@insolvia.ai` Google
Workspace login.

The two admin halves mirror their hostnames (`admin-api.insolvia.ai` /
`admin.insolvia.ai`): **8090 is the admin service, a JSON API** — `/health` is
its only browser-friendly URL and everything else 404s or wants a Google
token — and **the browsable staff UI is the portal on 3100**.

**Every area owns both halves.** `dev-up.sh` knows how to start that area — the
API's keeps its container's short-lived AWS credentials refreshed for as long as
`compose up` runs, the app's pins
port 3000 because Cognito registers that exact origin. `dev-down.sh` knows how
to stop it, which is not the same as killing the process that started it:
compose containers outlive their `up`, and a stray `npx` grandchild keeps
holding 3000. The root script delegates to both and re-implements neither.

Each `dev-down.sh` is idempotent and safe to run when nothing is up — teardown
that can fail is teardown you stop trusting. When a previous session left
things held — a closed terminal, a killed process, or a stack started from a
different checkout — `./scripts/dev-down.sh` runs all four at once; it is the
same code path `dev-up.sh`'s own Ctrl-C trap uses, so the clean exit and the
recovery cannot drift apart. To stop just one area, run that area's script.

Two things worth knowing:

- **You need an account and a firm before the app is usable, and one script
  makes both.** The hosted UI has no sign-up link and is not going to grow one
  — every pool sets `allow_admin_create_user_only`, because a public sign-up
  form on a bankruptcy-filing platform is an invitation to junk accounts. And
  an account only gets you past sign-in: the account lives in Cognito, firm
  membership lives in Postgres, and without the firm `/v1/me` reports no firm
  and everything else answers 403 — which reads as a broken build rather than
  a missing step. `./scripts/dev-aws-seed.sh` does both in order. The first
  run prompts for a password (no echo) and offers to save it to
  `~/.config/insolvia/dev.env` (chmod 600, outside the repo tree — this repo
  is public and an in-tree `.env` has been committed here once already); with
  the file in place, later runs and `e2e/scripts/dev-test.sh` need no prompt
  and no export. Only that script's Cognito half needs an AWS login, and
  only the first time; wiping the local stack (`down -v`) drops the firm, so
  re-run it after that — it then needs no AWS.
- **It needs no AWS session** (#624, ADR 0030 row 5). The API's compose stack
  is Postgres, a local S3 server ([RustFS](https://github.com/rustfs/rustfs),
  on `localhost:9000` — MinIO no longer publishes community images) and the
  API, which runs accepted jobs (packets, extraction) on an in-process queue
  and seals tax ids and filing credentials under a development-only key it
  refuses to compose outside `INSOLVIA_ENV=local`. The one AWS service is the
  shared dev Cognito pool the app signs in against — there is no fake
  Cognito. Until #623 the access log, tax ids, filings and approvals are the
  API's memory twins locally and forget on restart. Inviting a colleague or a
  portal client creates no pool user locally (the in-memory directory).
- **The first run of the day is slow.** Both compose stacks build images and
  Vite does its cold dependency scan, concurrently. The readiness wait is sized
  for that; a service still missing at the end says so and keeps trying.

## Per-machine AWS development resources

> **Paused with AWS, and optional (#624, ADR 0030).** Local development no
> longer needs any of this: `dev-up.sh` runs on Docker alone, and only
> `dev-aws-seed.sh`'s Cognito half reaches AWS. The per-machine stack below
> is for checking real IAM, KMS, S3 and SQS when AWS is back; the API's
> compose stack no longer reaches it — run `development_server` outside
> compose with `services/api/.env` naming it (`CASE_TABLE_NAME`,
> `JOB_QUEUE_URL`, …) and `worker_poller.py` beside it.

The `dev-aws-*` scripts provision a machine's **own** AWS resources.
Each developer machine gets its **own** isolated
resources (the tables, queues and buckets of `infra/envs/dev/`), named with a
persistent per-machine id so two developers can never collide. **Sign-in is
shared**: every machine uses the one development Cognito pool,
`insolvia-dev-users` (insolvia-services', ADR 0026), read through SSM —
setup stops, naming the missing parameter, if that pool has never been
applied. A machine set up
before ADR 0026 destroys its old per-machine pool on its next setup run;
`dev-aws-seed.sh` then puts your account in the shared pool. No `dev-setup.sh` runs it
for you; the layer's own commands are:

```bash
./scripts/dev-aws-setup.sh                      # provision + wire services/api/.env
./scripts/dev-aws-setup.sh --check              # verify state, resources, env file
./scripts/dev-aws-destroy.sh                    # tear it all down (machine id kept)
./scripts/dev-aws-destroy-orphan.sh <short-id>  # tear down a PREVIOUS machine-id's leftovers
```

A lost or regenerated `~/.config/insolvia/machine-id` orphans that old id's
environment: `dev-aws-destroy.sh` only ever inits the *current* id's state
key, so the old resources and state object survive every teardown.
`dev-aws-destroy-orphan.sh` takes the 12-char short id visible in the leftover
resource names (e.g. `insolvia-dev-<short-id>-cases`), locates that id's
own state object in the bucket, destroys everything the state tracks, and
removes the state object. It refuses the current machine's id, and without
`--yes` the embedded `terraform destroy` shows its plan and asks first.

The stores with no Postgres adapter yet (#623) fall back to their memory
twins in `development_server` when `CASE_TABLE_NAME` is unset — the local
stack's normal case. Everything else is Postgres, and `DATABASE_URL` is
required.

How it works:

- **Identity** — a UUID generated once into `~/.config/insolvia/machine-id`;
  its first 12 hex chars suffix every resource name
  (`insolvia-dev-<short-id>-waitlist`, `insolvia-dev-<short-id>-users`) and
  this machine's own Terraform state key
  (`insolvia/dev/<account-id>/<machine-id>/terraform.tfstate`).
- **Credentials** — your own AWS profile (the `default` profile; `--profile` /
  `AWS_PROFILE` override if your Insolvia session lives elsewhere). The scripts
  run `aws configure export-credentials` before every Terraform call — the
  profile uses the new `aws login` session format Terraform's SDK cannot read,
  so the export is required, not cosmetic.
- **Credentials in a container** — the API's and the admin service's
  `dev-up.sh` do **not** inject that exported set: it is a snapshot that
  expires 15 minutes to an hour later, and every KMS/Cognito call after
  that 500s with `ExpiredTokenException` (long `dev-test-integration.sh` runs
  died this way). Mounting `~/.aws` does not work either: the pinned boto3
  cannot read the `login_session` profile at all, and the newer botocore that
  can needs the `crt` extra *and* writes the rotated refresh token back into
  `~/.aws/login/cache` — refused by a read-only mount, and a second writer
  racing your CLI if not. Instead, while compose runs, the host re-exports
  every 60 s (`INSOLVIA_AWS_REFRESH_SECONDS`) into
  `~/.cache/insolvia/aws-container/<stack>/credentials.json` (0600, in a 0700
  directory, never the repo), and the container mounts that directory
  read-only at `/run/insolvia-aws` with a generated `AWS_CONFIG_FILE` whose
  `credential_process` is `cat` of the file. botocore treats process
  credentials as refreshable and re-reads before each set's `Expiration`, so
  the container outlives any one set. The file is deleted when compose exits
  and by `dev-down.sh`. If the `aws login` session itself ends, the refresh
  warns in the dev-up output and the container keeps the last set until it
  expires — `aws login --profile <p>` and the next refresh picks it up, no
  restart. `start_container_aws_credentials` in `dev-aws-common.sh` owns this.
- **Wiring** — setup upserts two gitignored `.env` files, and there is
  deliberately **no `.env.example` for either**: every value is an identifier
  for a resource `infra/envs/dev` creates per machine, so a copied template
  would name nothing. Run setup and it writes them.
  - `services/api/.env` — docker compose reads it for `${VAR:-default}`
    substitution in `services/api/docker-compose.yml`; `dev-up.sh` reads
    `AWS_PROFILE` from it to export credentials and requires
    `CASE_TABLE_NAME`. `AUTH_ISSUER_URL`/`AUTH_CLIENT_ID` point token
    verification at this machine's pool — the API fails **closed**, so without
    them every protected route answers 401.
  - `apps/insolvia_app/.env` — Expo loads it automatically and inlines the
    `EXPO_PUBLIC_*` values at build time. Without
    `EXPO_PUBLIC_COGNITO_DOMAIN`/`_CLIENT_ID` the app renders "sign-in is not
    configured" rather than failing loudly, so a missing file here is easy to
    mistake for the app simply not having sign-in yet. Both point at the same
    pool the API verifies against, so a local sign-in mints a token this
    machine's own API accepts.

  Destroy removes those keys, so `dev-up.sh` fails fast and the app returns to
  its unconfigured state until the next setup.
- **Safety** — destroy refuses to touch anything whose name does not match
  this machine's expected names. Local data lives in the compose stack, wiped
  with `docker compose -f services/api/docker-compose.yml down -v`. CI never touches `infra/envs/dev` beyond offline
  `terraform validate`.

## Production deploys have no script

There used to be a `prod-deploy.sh` here. It is gone on purpose: production
ships through the release pipeline — merge to `main`, staging deploys, and
approving the run's `promote` gate in the GitHub UI ships production. The
emergency paths (single-service `*-prod.yml`, `infra-prod.yml` plan/apply) are
plain `workflow_dispatch` in the Actions UI or `gh workflow run`. The
`insolvia-deploy` skill owns the full picture.

## Staging E2E setup (`staging-*.sh`)

One one-time script that gives the post-deploy auth round trip in
`.github/workflows/app-staging.yml` something to sign in as. The expected output
and how to tell it worked are in
[`../docs/runbooks/staging-e2e-setup.md`](../docs/runbooks/staging-e2e-setup.md).

```bash
./scripts/staging-github-set-secrets.sh            # prompts for the password, without echo
./scripts/staging-github-set-secrets.sh --check    # verify, change nothing
```

The accounts themselves are created by the seed step in `app-staging.yml` from
[`../seeds/staging.json`](../seeds/staging.json), so **adding a test user is an
edit to that fixture** — no script, no extra secret. The other human step is a
one-off `apply-ci-trust.sh`, run from insolvia-services, that lets the seed role
into the staging pool; the runbook has it.

The script neither writes nor generates a password into a file: this repo is
public, and the value exists only in your shell and in GitHub's encrypted secret
store. A seeded account must never enrol MFA — the pool allows it
(`mfa_configuration = "OPTIONAL"`), and a TOTP challenge is something a browser
test cannot answer, so the E2E job would hang and redden staging.

## Adding a new package

Give each package with real setup needs its own `<package>/scripts/dev-setup.sh`
for stack-specific steps (following `services/api/scripts/dev-setup.sh`), and
keep cross-cutting tools in the shared `scripts/dev-setup.sh`. A package whose
only "setup" is the workspace resolve does not get a script.
