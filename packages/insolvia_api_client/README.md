# insolvia_api_client

A typed client for the Insolvia API (`services/api`), published into the
workspace as `@insolvia-ai/api-client` and consumed by the Expo app. Its
methods are hand-written; its types and response validators are generated
from `services/api/openapi.json` (see below).

## Surface

```ts
import { InsolviaApiClient } from '@insolvia-ai/api-client';

const client = new InsolviaApiClient('https://staging-api.insolvia.ai');

const status = await client.health(); // GET /health
const confirmation = await client.joinWaitlist({
  // POST /v1/waitlist
  name: 'Ada Lovelace',
  firm: 'Lovelace Law LLC',
  email: 'ada@lovelace.law',
});
```

The constructor takes an optional `{ fetch }` override; without one it calls
the platform `fetch`, looked up at call time so a host that polyfills late
still works. There is no `close()` — `fetch` owns no client to release.

## Failure model

- **`ApiValidationException`** — a 400 with `{"error", "fields"}`; carries
  the per-field messages verbatim (keyed by JSON field name) so a form can
  surface each next to its input.
- **`ApiException`** — any other unexpected status, or a success status
  whose body is not valid JSON or does not match the spec; carries the
  status code and raw body.
- **Transport failures** (DNS, refused connection, timeouts) propagate
  untouched, as the `TypeError` `fetch` throws. Callers can distinguish "the
  API rejected this" from "the network is down" by type alone.

## Generated from the OpenAPI spec

[ADR 0031](../../docs/adr/0031-typed-api-fastapi-pydantic-generated-clients.md)
made `services/api/openapi.json` the contract. `npm run generate` writes
`src/generated/valibot.gen.ts` from it: one [valibot](https://valibot.dev)
schema per component and per operation response. The output is committed;
`npm test` regenerates into a temporary folder first and fails when the
committed copy differs, and CI runs this package's gate whenever the spec
changes.

- **Every response is validated.** `decodeExpected` checks the status, parses
  the body and runs the operation's validator. A body the spec rejects throws
  an `ApiException` naming the path (`"debtors.0.filing_role"`) but never the
  value, which may be a client's personal data.
- **Every public type comes from a validator** (`models.ts`: `v.InferOutput`
  for responses, `v.InferInput` for request bodies), so a type cannot claim
  what the runtime check does not enforce. The type names the app imports
  stayed; most are now aliases.
- **The wire shape is the type.** Request bodies are sent as the spec names
  them (snake_case where the API's model is, camelCase where it is). Only
  real client-side transforms stay hand-written: pruning empty fields from
  case-entity, debtor, library-creditor and firm-client bodies, the tax-id
  reduction, `feedUrl`, and `locatorPage`.
- **`src/enums.ts` narrows what the spec leaves open.** The server types many
  statuses as plain `str`. `generate.ts` writes the closed sets listed there
  into the spec in memory before generating, so they become `v.picklist` —
  a runtime check and a narrowed type, as the old hand parsers had. A
  `Literal[...]` on the server model makes an entry redundant, and
  `generate.ts` then fails until it is removed.

### Why hey-api with valibot

Chosen 2026-12-14 against the real spec (323 schemas, 234 operations), from
each project's own docs:

- **[openapi-typescript](https://openapi-ts.dev)** (+ openapi-fetch): types
  only, no runtime validation, and its README says it is in maintenance mode
  and no longer receiving updates.
- **[@hey-api/openapi-ts](https://heyapi.dev)** (pinned exact, as its docs
  ask before 1.0): generates zod or valibot schemas and stays out of the
  transport, so the client's hand-written methods, auth and error mapping
  stay as they were. **valibot** over zod because zod's `z.object` strips the
  keys of an `extra="allow"` model, where valibot's `objectWithRest` keeps
  them; and on size, every schema plus its library measured 17 KB gzip with
  valibot, 22.5 KB with zod-mini and 43 KB with zod.
- **[orval](https://orval.dev)**: also emits zod, but is built around
  generating the HTTP client itself. Not tried hands-on.
- **ajv standalone validators**: 225 KB gzip for this spec, and code
  generation that a strict CSP refuses at runtime.

The same generator serves the admin portal's client when it moves off its
hand types: another `createClient` call with the same plugin.

One generator bug is patched in `scripts/generate.ts`: hey-api 0.99.0 emits
a key-stripping `v.object({})` for `additionalProperties: {$ref}` (every
provenance map). The object resolver there fixes it, and `generate.ts`
fails if that output ever reappears.

## Conventions

- Tests stub the transport with a `fetch` stub. No live server, no test server.
- One runtime dependency, `valibot`, and no build step. `package.json` exports
  `./src/index.ts` directly, because Metro and Node >=24 both consume
  TypeScript natively. `src/{models,enums,exceptions,client}.ts` carry the
  client, with `src/index.ts` as the barrel and the package's only entry
  point.

## Running it locally

```sh
npm ci                                              # from the repo root
npx prettier --check packages/insolvia_api_client
npx eslint packages/insolvia_api_client
npm run typecheck --workspace @insolvia-ai/api-client
npm run test --workspace @insolvia-ai/api-client      # stale check, then vitest
npm run generate --workspace @insolvia-ai/api-client  # after the spec changes
```
