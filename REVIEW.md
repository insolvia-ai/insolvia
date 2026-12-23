# Review standards

Read by `/code-review` (and so by `/ship`) and by `scripts/dev-review.sh`, the
required `Agent review` gate. `CLAUDE.md` and each area's `CLAUDE.md` are
already in context; this file says what to flag and how hard.

## Always Important

- **Secrets or real data in the diff.** This repo is public. Credentials, tokens,
  real mailbox addresses, customer or case data, or a `.env` file of any kind.
- **A trust-boundary change on the client.** The app stays dumb; authorization
  and data access live in `services/api` (ADR 0001). A permission check moved
  into `apps/`, or an Expo Router `+api.ts` route / `src/server/`, is a defect.
- **Case data that skips provenance or confirm-before-entry**
  (`docs/reference/case-data-model.md`).
- **Hand-edited generated output**: `apps/insolvia_app/src/theme/brand-colors.ts`,
  `apps/insolvia_marketing/app/styles/brand.css`,
  `apps/insolvia_admin/src/styles/brand.css`, `brand/wordmark.svg`,
  `brand/icon.svg`, favicons and PWA rasters. Change `brand/*.json` and run
  `npm run tokens`.
- **Anything that only works on staging.** A change must say what it does
  locally and be testable locally; AWS is paused, so there is no staging.
- **Paid Expo or a UI library**: an `eas.json`, EAS packages, NativeWind,
  Tailwind in the app, or a third-party component library (ADR 0004).
- **The design system wired in from source**: a workspace member, `file:` or
  `link:` to it (ADR 0010).
- **A behaviour change without a test in the right tier.** New or changed
  behaviour needs a test at the tier that owns it — unit, integration, e2e
  flows or e2e smoke (ADR 0021; the `insolvia-testing` skill says which, and
  where the file goes). A test in the wrong tier does not count: a mocked unit
  test for a route's authorization, say.
- **A test weakened, skipped or deleted without a stated reason.** A removed
  assertion, a loosened expectation, `skip`/`only`/`xfail`, or a deleted test
  file, with no reason in the diff or the commit message.
- **A new route or permission without its role coverage.** Every role must be
  exercised against it — allowed and refused — in the integration role matrix
  or the per-persona e2e flows, not only the role the feature is for.
- **A change that cannot be tested locally and does not say so.** If it truly
  cannot (the OIDC deploy role, a real CloudFront distribution, SES production),
  the change must say so and give the nearest local approximation.
- **A required-check job `name:` renamed** in a `*-pr.yml` without
  `scripts/update-ruleset.sh` — it orphans the gate on `main`.

## Flag as Nit at most

- A screen hand-rolling a component `@insolvia-ai/design-system` already ships.
- A fact restated in a second doc instead of linked to its one owner.

Report at most five Nits per review.

## Do not report

- Files under `.agents/skills/` (installed, not ours).
- Lockfile churn that matches a manifest change in the same diff.
- Infrastructure that is written but unapplied — AWS is paused on purpose.
