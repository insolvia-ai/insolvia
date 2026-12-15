# ADR 0031 — The API is FastAPI with pydantic models; the spec is committed and the clients are generated from it

- **Status:** Accepted 2026-12-14, decided by the maintainer in chat ("I would
  refactor this code to high heaven if necessary to do this right"). Being built
  as one stack of PRs.
- **Date:** 2026-12-14
- **Amends:** plan decision **D6** (Flask becomes FastAPI; Python, Mangum and
  Lambda stand). The API client's "Why hand-written, not generated" decision
  (`packages/insolvia_api_client/README.md`) is superseded.
- **Stands unchanged:** [0001](0001-client-stays-dumb-trust-boundary.md),
  [0012](0012-shared-python-domain-package.md) (the domain stays in
  `insolvia_core`, which does not take pydantic),
  [0030](0030-postgres-replaces-dynamodb.md).
- **Research:** [`typed-api-responses-2026-12-14.md`](../research/typed-api-responses-2026-12-14.md).
  The sibling project `aperture` runs the same pattern (FastAPI with
  `response_model=` on every route, `app.openapi()` committed with a `--check`
  test, all through Mangum on Lambda).

## Context

`mypy --strict` passes on every service, but response bodies are typed as
`dict[str, object]`. About 76 hand-written `*_json()` helpers produce them, so
mypy checks neither field names nor field types. Two TypeScript clients mirror
those shapes by hand:

- the app's `@insolvia-ai/api-client`, with runtime parsers and contract tests
  that run against copied JSON;
- the admin portal, which casts `response.json()` to `T`.

Nothing ties the Python shape to the TypeScript one. Renaming a field on the
server passes every gate and fails at runtime. The API has no spec and no
reference documentation. The client README's reason for skipping a spec was
written when the API had "two endpoints"; it now has 133 routes.

## Decision

1. **`services/api` and `services/admin` move from Flask to FastAPI.** Mangum
   stays; the `WsgiToAsgi` shim goes. uvicorn replaces gunicorn locally.
2. **Every route declares a pydantic model for its request body and for its
   response** (`response_model=` or the return annotation). These models live
   in the service, beside its routes. They are the wire format: camelCase
   field names, and optional fields left out rather than sent as `null`, as the
   wire works today. The `*_json()` helpers are removed. `insolvia_core` keeps
   its dataclasses and takes no pydantic dependency.
3. **The error body is a model too**, the same shape as now (`error`, `fields`,
   …), declared on every route's error responses.
4. **Each service commits its spec**: `services/<svc>/openapi.json`, written
   deterministically (sorted keys, trailing newline) by
   `python -m insolvia_<svc>.openapi_doc`. `--check` fails on a stale copy and
   runs in `dev-test.sh` and the PR workflow. A change to the API is therefore
   always visible as a diff to the spec.
5. **Both TypeScript clients get their types from the spec**, and responses
   are validated at runtime instead of cast. The generator is chosen in the
   PR that adopts it, from its primary docs and its current maintenance
   status. The app client keeps its hand-written public surface (method names,
   error classes) on top of the generated types.

   > **Amended 2026-12-14 (the generator).** The app client generates valibot
   > validators with `@hey-api/openapi-ts` and takes its types from them; the
   > reasons are in [`packages/insolvia_api_client/README.md`](../../packages/insolvia_api_client/README.md#generated-from-the-openapi-spec).
6. **Reference documentation is FastAPI's own** `/docs` page, served by the
   local stack and by staging. Prod turns it off (`docs_url=None`) because the
   API is not public.
7. **Migration runs route group by route group.** Until the last group moves,
   the FastAPI app mounts the remaining Flask app (WSGI middleware), so every
   PR in the stack is green and runs locally. The last PR removes Flask.

## Consequences

- One model defines a response for mypy, for the runtime, for the spec and for
  both clients. A field rename breaks the TypeScript build in the same PR.
- pydantic is now loaded on every Lambda cold start. aperture runs this stack
  in production; the research measured about 24 ms to import pydantic on a
  warm laptop and found no primary-source figure for Lambda.
- The client's "no dependencies" rule gives way to whatever the chosen
  generator and validator need. That PR records the choice.
- The contract tests in `insolvia_api_client` stop pinning shapes, which the
  generated types now do, and test the client's behaviour instead.
