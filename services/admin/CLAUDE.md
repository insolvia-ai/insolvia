# services/admin — agent rules

FastAPI + Mangum on Lambda
([ADR 0031](../../docs/adr/0031-typed-api-fastapi-pydantic-generated-clients.md)):
cross-tenant firm administration (#212) — the provisioning surface #178 asked for. Human docs: [`README.md`](README.md).
Gate: `scripts/dev-test.sh` (ruff + mypy + spec check + pytest, exactly as CI).

- **Layered `core / api / adapters / entrypoints`**, enforced by
  `tests/unit/test_architecture.py` — same direction rules as the tenant API,
  plus one of its own: **`insolvia_api` is out of bounds everywhere**;
  shared domain comes only from
  [`packages/insolvia_core`](../../packages/insolvia_core/CLAUDE.md)
  (non-editable install — re-run `pip install -r requirements.txt` after
  editing the package).
- **The caller is a STAFF principal, never a firm user** — a Google
  Workspace ID token (a `staff: Staff` parameter, `api/auth.py`; issuer +
  audience + `hd` checks in `insolvia_core.auth`), and the cross-issuer 401 is the service's security
  invariant: a firm-pool token must die in verification, and
  `tests/unit/test_firm_routes.py` pins it. There is deliberately no third
  authenticated-but-unpermitted state here — the Workspace check IS the
  authorization ([ADR 0011](../../docs/adr/0011-cross-tenant-administration-is-a-separate-principal-class.md)).
- **Firm ids appear in URLs here**, which ADR 0009 forbids the tenant API —
  the routes module's docstring owns why the rule does not transfer. Every
  read that takes one still resolves firm-scoped.
- **Every mutation writes an audit row** (`core/audit.py`) naming the staff
  caller — #178's hard requirement. The `admin_audit_log` grant is INSERT only; the
  provenance a portal DISPLAYS comes from the firm item's `createdBy`
  fields, never from reading this log.
- **The seeder lives here** (`entrypoints/seed.py`) — provisioning tooling
  has one home. Its dev/staging-only fence is load-bearing; prod provisioning
  is this service's HTTP surface, with the audit trail, and nothing else.
- Local dev: the suite, the bare dev server and the compose stack
  (`scripts/dev-up.sh`, port **8090** — the API owns 8080) run in-memory.
  Only the optional per-machine stack's `scripts/dev-aws-setup.sh` writes a
  `services/admin/.env`, and it stays unapplied while AWS is paused
  ([`aws-paused.md`](../../docs/runbooks/aws-paused.md)).
  `GOOGLE_CLIENT_ID` unset fails CLOSED — staff routes 401.
- Logs are one JSON line per request, metadata only — never bodies, never
  claims, and never a firm name next to an error.

## Routes and wire models (ADR 0031)

The tenant API's [**Routes and wire models**](../api/CLAUDE.md#routes-and-wire-models-adr-0031)
is the rulebook here too — `WireModel`, null vs absent, `WireRoute`, plain
`def`, typed-not-ruled bodies, raised errors. What differs:

- **The wire pieces are this service's own copies** (`api/schemas/base.py`,
  `api/routing.py`, `api/errors.py`), because `insolvia_api` is out of
  bounds. A change to one there is a change to make here too.
- **A staff route takes `staff: Staff`** (`api/auth.py`); the spec derives
  its 401. There is no 403 to derive.
- **A request body that is not a JSON object** answers the per-field 400
  `{"body": "A JSON object body is required."}` it always did
  (`app_factory.validation_body`), not the api's `message`.
- **Model names are the admin portal's TypeScript types** — `test_wire.py`
  refuses a `__` clash. After any route or model change,
  `PYTHONPATH=src .venv/bin/python -m insolvia_admin.openapi_doc` and commit
  `openapi.json`; `dev-test.sh` fails on a stale one.
- **Docs**: `/docs` and `/openapi.json` are served unless `API_DOCS=off`;
  Terraform writes `off` for prod (`api_docs` on `modules/admin_service`).
