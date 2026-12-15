# insolvia_api_client — agent rules

Typed client for `services/api`, consumed by the Expo app as
`@insolvia-ai/api-client`: hand-written methods, generated types and response
validators. Human docs: [`README.md`](README.md).

Gated by `.github/workflows/api-client-pr.yml` (the `API client` job): format,
lint, typecheck, test.

- **`services/api/openapi.json` is the contract** (ADR 0031). After it
  changes, run `npm run generate --workspace @insolvia-ai/api-client` and
  commit `src/generated/`; `npm test` fails first while that copy is stale.
  Never edit `src/generated/` by hand.
- **Types come from the generated validators** (`Out<>`/`In<>` in
  `models.ts`), never hand-written interfaces, and every response goes
  through `decodeExpected` with its operation's validator — no `as T`.
- **Request bodies are the wire shape** the spec names. A client-side
  transform (pruning, the tax id) is a small named function in `models.ts`.
- **A status the server types as `str`** gets its closed set in
  `src/enums.ts`, which `generate.ts` writes into the spec before generating.
- Every endpoint added to the API gets a hand-written method here and a
  behaviour test (path, method, body, error mapping) against a stubbed fetch.
- **One runtime dependency, `valibot`**; `@hey-api/openapi-ts` is the only dev
  dependency. Both pinned exact. Platform `fetch`, no HTTP library.
- **No build step** — `package.json` exports `./src/index.ts`, which Metro and
  Node >=24 consume directly. Write relative imports with a literal `.ts`
  extension (`from './models.ts'`); the `//allowImportingTsExtensions` comment
  in the root `tsconfig.base.json` owns that rule and the trap it avoids.
- **The module split is `src/{models,enums,exceptions,client}.ts`** plus
  `src/generated/`, with `src/index.ts` as the barrel and the package's only
  entry point. What the barrel re-exports is the public surface.
- The root `tsconfig.base.json` is strict and `erasableSyntaxOnly` is
  load-bearing — no `enum`, no `namespace`, no constructor parameter
  properties. `npm run typecheck --workspace @insolvia-ai/api-client` is what
  catches them.
- The test imports the client **by package name**, not by relative path, so it
  exercises the real export map.
