# services/api — agent rules

FastAPI + Mangum on Lambda ([ADR 0031](../../docs/adr/0031-typed-api-fastapi-pydantic-generated-clients.md));
route groups not yet migrated still run on Flask, mounted beneath it. Human
docs: [`README.md`](README.md). Run with `scripts/dev-up.sh`; unit gate
`scripts/dev-test.sh` (ruff + mypy + spec check + pytest, exactly as CI);
integration tier `scripts/dev-test-integration.sh` (the running API over
HTTP, signed in — [ADR 0021](../../docs/adr/0021-test-tiers-and-seed-fixtures.md)).
`tests/__init__.py` is the map of the tiers.

- **Layered `core / api / adapters / entrypoints`** with the dependency
  direction enforced by `tests/unit/test_architecture.py`: `core` depends on nothing
  else; `api` depends only on `core`. The firm domain, token verification, the
  case domain (cases, debtors, documents, case collections, provenance —
  ADR 0016), and their adapters live in the shared
  [`packages/insolvia_core`](../../packages/insolvia_core/CLAUDE.md)
  ([ADR 0012](../../docs/adr/0012-shared-python-domain-package.md)) — its
  domain modules count as core-direction imports, its `adapters` as adapters.
  It is installed from `requirements.txt` by local path and is NOT editable:
  after editing the package, re-run `pip install -r requirements.txt` here.
- **The client stays dumb.** Every client capability is an API endpoint — no
  client (web, desktop, our own SSR Lambdas) ever talks to AWS data stores
  directly. Trust boundary:
  [ADR 0001](../../docs/adr/0001-client-stays-dumb-trust-boundary.md).
- **Routes are public unless they authenticate** (`api/auth.py`, issue #79):
  a FastAPI route by taking a `StaffPrincipal`/`Member`/`Client` parameter,
  a Flask one by `@require_auth` applied *below* the route decorator, or the
  check never runs.
  Auth verifies the Cognito **access** token (`client_id`, never `aud`) and
  **fails closed**: missing `AUTH_ISSUER_URL`/`AUTH_CLIENT_ID` is a 401 on
  every protected route, never a bypass. `/health`, `POST /v1/waitlist`, and
  `POST /v1/unsubscribe` are deliberately public.
- **There is a third state: authenticated *and permitted*.** A case belongs to
  a **firm**, not to whoever opened it. `current_accessor()` resolves the
  caller's firm user (`insolvia_core.firms`) and answers **403** when there is
  none — a different failure from 401, and not hidden behind a 404 because it
  is a fact about the caller's own account. `@requires(FEATURE, LEVEL)` goes
  below `@require_auth`, same "or it never runs" rule. Everything about who may
  see which case is `insolvia_core.access.may_see_case`, in one place on
  purpose.
  `/v1/me` is the ONE route that resolves without requiring — it reports the
  firm, or reports its absence, so a new user has something to render.
- **Logs are one JSON line per request, metadata only** — never bodies or PII
  (GLBA). A failed auth logs a category (`AuthFailureReason`), never the token
  or a claim.
- **CORS is an exact-origin allowlist** (`core/config.py`), no wildcard.
- **The firm and case stores are Postgres** (ADR 0030): locally the Docker Postgres in
  `docker-compose.yml`, `DATABASE_URL` required. So are the filings,
  approvals, tax ids, the credential vault and the access log (#623). The
  KMS keys still come from this machine's AWS dev stack.
- **Minutes-long work is a pipeline job, never an endpoint**
  ([ADR 0018](../../docs/adr/0018-sqs-queue-and-worker-lambda-over-step-functions.md)):
  the API accepts a job (`api/routes/jobs.py`) and a separate worker Lambda
  runs it. A new job kind is a plain callable: dependency-free workers
  register in `core/jobs.WORKERS`; store-reading ones (packet assembly,
  `core/packet_assembly.py`; AI review, `core/petition_review.py`) are
  composed by the worker entrypoints, with their kind named in
  `core/jobs.KINDS` so the accept endpoint admits it — heavy dependencies
  go in the **worker** Docker stage (`requirements-worker.txt`), not the
  API's. The AI review is the repo's Claude seam: model, retention posture
  and where the call runs are
  [ADR 0019](../../docs/adr/0019-ai-review-calls-anthropic-from-the-worker.md),
  which extraction (8.7) inherits.
  `core/jobs.py` owns the queue message contract; both entrypoints
  (`worker_lambda`, the local `worker_poller`) parse with it, and
  `tests/unit/test_jobs.py` pins the wire shape.

## Routes and wire models (ADR 0031)

Every route module is on FastAPI; `api/flask_app.py` holds no blueprint
and is removed with Flask itself in the migration's last PR. A new route
module gets a router in `app_factory.ROUTERS` and a schema module, and
`openapi.json` is regenerated and committed.

- **One schema module per route module**: `api/routes/<x>.py` →
  `api/schemas/<x>.py`. A shape two groups send (an address, a letterhead, `Liens`,
  `OutputOptions`) lives in the module of the domain that owns it and is
  imported. Two models never share a name — FastAPI would rename both to
  `module__Name` in the spec and in the generated clients;
  `test_wire.py` refuses it. Prefix the narrower one (`MeansTestHousehold`,
  `FilingChecklistItem`). Name models for what they ARE, no `Response`/`Schema` suffix:
  `Me`, `CourtsRelease`, `WaitlistReceipt`; a request body is the act
  (`MeUpdate`, `WaitlistSubmission`).
- **Every model extends `schemas.base.WireModel`**: snake_case in Python,
  camelCase on the wire. Where the wire is ALREADY snake_case (core's stored
  item shapes: `postal_code`, `bar_number`), use `SnakeWireModel` — the
  rule is "reproduce today's wire", never "fix it in passing".
- **Null vs absent is the field's declaration** (`schemas/base.py`):
  `x: T | None` (no default) is always sent, `null` included;
  `x: T | None = None` is left out unless the route sets it. Read the old
  `*_json()` helper and the client's contract tests
  (`packages/insolvia_api_client/src/index.test.ts`) to tell which. No other
  defaults on response fields — they would be left out too.
- **A router is `APIRouter(route_class=WireRoute)`** (`api/routing.py`);
  `tests/unit/test_wire.py` refuses anything else and any route without a
  response model. Declare the response by the **return annotation**
  (`def read_me(...) -> Me:`) and return a model built by field name.
  Status codes go on the decorator (`status_code=201`); a 204 route is
  `status_code=204` and `-> None` (an empty body).
- **Routes are plain `def`, never `async def`**: every store is blocking
  psycopg, and FastAPI runs a `def` route on its thread pool.
- **Request bodies are typed, not ruled.** The model gives the spec and the
  types; core's parser stays the validator, because its per-field messages
  are the wire. Pass it exactly what was sent:
  `parse_x(body.model_dump(by_alias=True, exclude_unset=True))`. Fields a
  parser checks for presence are `T | None = None`. A body cap is
  `dependencies=[Depends(max_body(4 * 1024))]`.
- **Errors are raised, never returned**: core's `ApiError` subclasses become
  `ErrorBody` through the one map in `api/errors.py` (byte-identical to
  Flask's). A failed model is a 400 `ValidationError` with a `message`, never
  FastAPI's 422. The spec derives the 400 (a body), the 401 (authenticates)
  and the 403 (`Member`/`permitted`/`Client`); declare the rest:
  `responses=responses(404, 409)`.
- **Dependencies are parameters**: `deps: Deps` for the ports (a missing
  optional store raises `RuntimeError`, as before), `principal:
  StaffPrincipal`, `accessor: Member` (or `MaybeMember`, `/v1/me` only),
  `Annotated[Accessor, Depends(permitted(FEATURE, LEVEL))]`,
  `client: Client` / `ClientPrincipal` for `/v1/portal/` (and only there —
  `test_portal_routes.py` walks both route tables). `fresh_sign_in(principal,
  max_age)` replaces `require_fresh_sign_in`.
- **Tests drive the whole app**: the `client` fixture is
  `fastapi.testclient.TestClient` over `create_app`, which reaches the
  Flask routes too. Write `response.json()`, `client.request("DELETE", path,
  json=...)` (httpx's `delete` takes no body), `content=`/`params=` not
  `data=`/`query_string=`.
- **After any route or model change**: `.venv/bin/python -m
  insolvia_api.openapi_doc` and commit `openapi.json`; `dev-test.sh` fails on
  a stale one.
