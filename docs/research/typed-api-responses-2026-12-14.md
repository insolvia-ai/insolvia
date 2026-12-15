# Typed API response bodies, end to end — 2026-12-14

An investigation of how to type HTTP response bodies from the Python services
through to the TypeScript clients, and which of the common practices fit a
repo with one maintainer. Repository claims were checked against the tree at
`210645bf` (2026-12-14). Library versions and release dates are as of the same
day, read from PyPI's and npm's JSON APIs unless a doc page is cited.

**This is a snapshot, not an owner of any fact.** If a recommendation here is
adopted, it belongs in the owners it names: `packages/insolvia_api_client`'s
`README.md`/`CLAUDE.md`, the services' `CLAUDE.md`s, and an ADR if the
"no codegen" decision changes.

**Fact and judgement are marked.** A claim with a link is sourced. A claim
marked *(verified locally)* was run on this machine, with nothing installed
and nothing in the repo changed. A claim marked *(judgement)* is my opinion.

Method: read `docs/CLAUDE.md`, ADRs 0001, 0008 and 0021, the api client's
`README.md`, `CLAUDE.md`, `client.ts` and `index.test.ts`, the admin portal's
`src/api/client.ts`, a sample of the `*_json()` helpers and the `# type: ignore`
sites. Ran mypy 2.3.0 (already in `services/api/.venv`) on a scratch file
outside the repo, and timed an import with the same venv. Read the primary
sources linked inline.

---

## 1. Summary

- **The cheapest real gap-closer is `TypedDict` return types on the `*_json()`
  helpers.** It is stdlib, it costs nothing at runtime, and mypy 2.3.0 rejects
  a misspelled, missing or extra key in a dict literal returned as one
  *(verified locally)*. Flask's own typing accepts a `TypedDict` as a route
  return value (§ 3.1). `NotRequired` expresses this API's rule that an
  unknown member is left out, not sent as `null`.
- **The same `TypedDict`s remove the 12 `# type: ignore[arg-type]` in
  `insolvia_core/src`.** With `changes` typed as a `total=False` `TypedDict`,
  both `SomeChanges(**changes)` and `replace(x, **updates)` type-check with no
  ignore *(verified locally)*.
- **The drift gap between Python and TypeScript is the copied JSON.** The
  client's contract tests pin literals copied by hand from the routes
  (`index.test.ts:1-11`), so a server change that nobody copies across breaks
  nothing. A golden file **written by the Python tests and read by the TS
  tests** closes that with no new dependency and no codegen, and the repo
  already uses goldens (`services/api/tests/unit/goldens/`, regenerated with
  `UPDATE_FORM_GOLDENS=1`) *(judgement on fit; the pattern exists)*.
- **The admin portal's `request<T>()` is the one unsound path.** It returns
  `payload as T` (`apps/insolvia_admin/src/api/client.ts:125`). TypeScript's
  handbook says an assertion has no runtime check (§ 5.1). Six routes; small
  hand parsers like the api client's fix it.
- **Not recommended now:** pydantic or msgspec models in the request path,
  Flask OpenAPI extensions, Pact, and zod/valibot/arktype. Each adds a
  dependency or a framework change to fix a problem the three steps above
  already fix *(judgement)*. A JSON Schema snapshot generated at test time is
  the one optional add-on worth keeping in reserve (§ 4.1).

## 2. The current state, verified

The brief's numbers were close; the tree at `210645bf` says:

| What | Count | Where |
|---|---|---|
| `def *_json(...) -> dict[str, object]` (single-line signatures only, so a floor) | **76** | 45 in `services/api/src`, 31 in `packages/insolvia_core/src`; none in admin, mcp, filing |
| `# type: ignore[arg-type]` | **12** in `insolvia_core/src`, 21 in its tests, 4 in `services/*/src` | e.g. `tasks.py:261` `TaskChanges(**changes)`, `firms.py:1090` `replace(firm, ..., **updates)` |
| Flask routes in `services/api` | ~133 decorators | `api/routes/` |
| `TypedDict` uses in `src/` | 2 | `adapters/anthropic/extraction_model.py`, `mcp/core/tools.py` |

- The helpers return a `dict[str, object]` that the route passes to `jsonify`
  (e.g. `firm_questionnaire.py:77`). mypy sees `object` values under `str`
  keys, so a renamed or mistyped field is not a type error.
- `packages/insolvia_api_client` has no dependencies, and its runtime decoding
  is hand-written: `requireString`, `requireNullableString`, `caseFromJson`
  and so on in `client.ts:3313-3546`. The doc comment on `requireString`
  already states the reason: a cast "checks nothing at runtime".
- **Drift found:** the client `README.md` § "Why hand-written" justifies the
  decision partly by the API having "**two endpoints**". `client.ts` is now
  5,871 lines. Its revisit trigger ("when the API surface grows past a handful
  of endpoints") has fired by its own terms. That paragraph is out of date in
  its owner whatever this note concludes.
- `pydantic` 2.14.3 is **already in `services/api/.venv`**, pulled in by
  `anthropic==1.3.0` from `requirements-worker.txt`. It is not in
  `requirements.txt`, so the request-path Lambda does not ship it.

## 3. The Python side: typing the body

### 3.1 What Flask accepts

- A view that returns a `dict` or `list` gets `jsonify()` called on it
  ([Flask 3.1 quickstart, "About Responses"](https://flask.palletsprojects.com/en/stable/quickstart/#about-responses)).
- Flask's `ResponseValue` type includes `t.Mapping[str, t.Any]`, with the
  in-source comment "Only dict is actually accepted, but Mapping allows for
  TypedDict" (`flask/typing.py` in Flask 3.1.2, read from the installed
  package). A route annotated `-> ResponseReturnValue` that returns
  `(some_typed_dict, 200)` passes `mypy --strict` *(verified locally)*.
- Flask itself recommends "a serialization library" for complex types, and
  leaves the choice to community extensions (same quickstart page).

### 3.2 The options, and what mypy checks for each

| Option | What mypy checks on the response | Runtime cost | Dependency |
|---|---|---|---|
| **`TypedDict`** ([PEP 589](https://peps.python.org/pep-0589/), Python 3.8) | Keys and value types of dict literals; missing required keys; unknown keys in a literal ([mypy docs](https://mypy.readthedocs.io/en/stable/typed_dict.html)) | None. It is a plain `dict` at runtime | stdlib |
| **dataclass + a serializer** | The dataclass fields, but not the wire names (`claimId` vs `claim_id`) or the "absent vs null" rule, which live in the serializer | One extra conversion per response | stdlib, unless the serializer is a library |
| **pydantic v2 `BaseModel` / `TypeAdapter`** | Model fields (pydantic ships a mypy plugin); `TypeAdapter` validates and serializes `TypedDict`s and dataclasses too ([pydantic docs](https://pydantic.dev/docs/validation/latest/concepts/type_adapter/)) | Validation or serialization per response; each `TypeAdapter` instantiation "will construct a new validator and serializer", so build it once ([performance](https://pydantic.dev/docs/validation/latest/concepts/performance/)) | `pydantic` 2.14.4 (2026-11-19) + `pydantic-core`, `annotated-types`, `typing-extensions`, `typing-inspection` |
| **msgspec `Struct`** | Struct fields; "works with mypy and pyright" ([msgspec.dev](https://msgspec.dev/)); also encodes `TypedDict`, dataclasses and attrs ([supported types](https://msgspec.dev/supported-types.html)) | Per-response encode, claimed fast | `msgspec` 0.23.0 (2026-11-28), no required dependencies |

`TypedDict` details that matter here:

- **`NotRequired`** ([PEP 655](https://peps.python.org/pep-0655/), Python 3.11)
  marks a key that may be absent. That is exactly the rule in
  `liens.py:243-246` ("absent members ABSENT rather than null"). A builder
  that conditionally sets `body["assetId"]` type-checks against a
  `NotRequired[str]` key.
- **Extra keys.** A `TypedDict` is open by default and may hold "an unknown
  set of additional items" through subtyping
  ([typing spec](https://typing.python.org/en/latest/spec/typeddict.html)),
  but a dict *literal* with an unknown key is still an error. The builders
  return literals, so the open default is not a gap in practice *(verified
  locally: `Extra key "seniorLien"`)*. `closed=True`
  ([PEP 728](https://peps.python.org/pep-0728/), Final, Python 3.15) needs
  `typing_extensions` ≥ 4.13 on 3.12. Not worth adding *(judgement)*.
- **`ReadOnly`** ([PEP 705](https://peps.python.org/pep-0705/), Python 3.13)
  is not in `typing` on 3.12. mypy says to import it from `typing_extensions`
  *(verified locally)*. It adds nothing for a body that is built and then
  serialized at once *(judgement)*.
- **Assignability.** A `TypedDict` is assignable to `Mapping[str, object]` but
  not to `dict[str, object]`, and never the reverse
  ([typing spec](https://typing.python.org/en/latest/spec/typeddict.html);
  [mypy docs](https://mypy.readthedocs.io/en/stable/typed_dict.html)). So
  callers that take a helper's result as `dict[str, object]` must widen to
  `Mapping[str, object]`, and nested helpers must return the nested
  `TypedDict`, not `dict`.
- **`**kwargs` unpacking.** [PEP 692](https://peps.python.org/pep-0692/)
  (Final, Python 3.12) shows `foo(**typed_movie)` accepted where a plain
  `dict[str, object]` is an error. mypy 2.3.0 applies the same check when
  a `total=False` `TypedDict` is unpacked into a frozen dataclass
  constructor and into `dataclasses.replace` *(verified locally)*. That is the
  fix for the 12 ignores in core.

### 3.3 Flask extensions that type the body for you

All of these move the response shape into the route decorator and emit an
OpenAPI document. Maintenance status from PyPI release dates:

| Package | Latest (date) | Model layer | Note |
|---|---|---|---|
| [flask-smorest](https://github.com/marshmallow-code/flask-smorest) | 0.47.0 (2026-03-22) | marshmallow + webargs + apispec | marshmallow schemas are not mypy-visible types |
| [APIFlask](https://github.com/apiflask/apiflask) | 3.1.3 (2026-11-02) | marshmallow **and** pydantic, both required deps | brings flask-marshmallow, webargs, flask-httpauth, apispec, pydantic |
| [spectree](https://github.com/0b01001001/spectree) | 3.0.0 (2026-09-10) | pydantic or msgspec (extras) | decorator-based, framework-agnostic |
| [flask-openapi3](https://github.com/luolingchun/flask-openapi) | 4.3.2 (2026-05-09) | pydantic (required) | replaces `Flask`/`Blueprint` with its own classes |
| [flask-pydantic](https://github.com/pallets-eco/flask-pydantic) | 0.14.0 (2025-12-22) | pydantic | validation only, no OpenAPI |

All five are maintained (a release in the last 12 months). Every one of them
needs either a rewrite of ~133 route signatures or a second model layer beside
the domain dataclasses. That is a lot of change for one person to fix a
type-check gap that `TypedDict` fixes in place *(judgement)*.

### 3.4 Cold start

- I found **no primary-source figure** for pydantic's or msgspec's import cost
  on Lambda. AWS's guidance is general: initialization code outside the
  handler is the main cold-start cost
  ([Lambda SnapStart best practices](https://docs.aws.amazon.com/lambda/latest/dg/snapstart-best-practices.html)).
  Pydantic's [AWS Lambda page](https://pydantic.dev/docs/validation/latest/integrations/aws_lambda/)
  covers packaging, not import time.
- *(verified locally, arm64 macOS, Python 3.12.13, warm disk, three runs)*:
  `import flask` ≈ 50 ms; `import pydantic` plus building one `TypeAdapter`
  over a two-key `TypedDict` ≈ 24 ms. The first, cold-disk run was 254 ms.
  This is a laptop, not Lambda; treat it as a direction, not a number.
- `TypedDict` adds nothing at import beyond defining the class.

## 4. Keeping Python and TypeScript from drifting

| Approach | What catches a drift | New dependency | Keeps "no codegen"? |
|---|---|---|---|
| **A. Shared golden files** — Python unit tests (Flask test client) write each response body to committed JSON; the TS contract tests read those files instead of literals | A server change rewrites the golden → the TS parser test fails on the new file, or the golden diff shows up in review | none | **Yes** |
| **B. JSON Schema snapshot** — generate a schema from the `TypedDict`s at test time, commit it, fail if regeneration differs | Any shape change shows as a schema diff | pydantic (dev only; already in the dev venv) or msgspec | Yes, if nothing is generated *from* it |
| **C. Validate TS fixtures against that schema** | A TS fixture that no longer matches the schema | a JSON Schema validator on one side | Yes |
| **D. Generate TS types** (`openapi-typescript`) | Type errors in the client after regeneration | openapi-typescript 7.13.0 (2026-02-11) + 6 runtime deps of the CLI | **No** |
| **E. Contract tests against a running local server** | Any mismatch, end to end | none (the integration tier exists) | Yes |
| **F. Pact** | Consumer expectations replayed against the provider | `@pact-foundation/pact` 17.1.4 (16 runtime deps) + a Python verifier, and a broker or a file hand-off | Yes |

Notes on each:

- **A** is a pattern the repo already runs:
  `services/api/tests/unit/goldens/*.json` with `UPDATE_FORM_GOLDENS=1` to
  regenerate (`test_form_projections.py:10, 1434`). Extending it to response
  bodies means the TS tests stop holding a second, hand-copied truth. It
  answers ADR 0008's worry that "generated clients regenerate and the break
  disappears": the break still happens, in the hand-written parser
  *(judgement)*.
- **B.** pydantic emits JSON Schema "compliant with" Draft 2020-12 and OpenAPI
  3.1.0, and `models_json_schema` puts several models in one document with
  shared `$defs`. `mode='serialization'` is the right mode for response bodies
  ([pydantic JSON Schema](https://pydantic.dev/docs/validation/latest/concepts/json_schema/)).
  msgspec's `json.schema_components` does the same, targeting "JSON Schema
  2020-12 and OpenAPI 3.1" ([msgspec JSON Schema](https://msgspec.dev/jsonschema.html)).
  OpenAPI 3.1's Schema Object "is a superset of JSON Schema Specification
  Draft 2020-12" ([OAS 3.1.0 § 4.4](https://spec.openapis.org/oas/v3.1.0.html)),
  so a schema from either library drops into an OpenAPI document later
  unchanged.
- **D.** openapi-typescript produces "runtime-free types" from OpenAPI 3.0 and
  3.1 ([docs](https://openapi-ts.dev/introduction)). Types alone do not
  validate a response at runtime, so the hand parsers would stay anyway. The
  same page now carries a notice that **openapi-typescript is in maintenance
  mode** (read 2026-12-14). That counts against making it a new dependency
  today *(judgement)*.
- **E.** ADR 0021's integration tier already runs against a live API over HTTP
  (`services/api/tests/integration/`). It needs a Cognito sign-in, which only
  the shared dev pool provides while AWS is paused. Fine as a backstop, too
  slow to be the main drift check *(judgement)*.
- **F.** Pact's docs say it is most valuable when you "control the development
  of both the consumer and the provider", but list "functional testing of the
  provider" as out of scope and a team on the other side that won't use Pact
  as a poor fit ([Pact: what is it good for](https://docs.pact.io/getting_started/what_is_pact_good_for)).
  Its payoff is coordination between teams deploying on their own schedules.
  Here one person changes both sides in one PR, and A catches the same break
  with no broker *(judgement)*.

## 5. The TypeScript side: runtime validation

### 5.1 What TypeScript guarantees

- "Because type assertions are removed at compile-time, there is no runtime
  checking associated with a type assertion. There won't be an exception or
  `null` generated if the type assertion is wrong"
  ([Everyday Types, Type Assertions](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html#type-assertions)).
  So `response.json() as T` gives a `T` that may be anything.
- A type predicate "takes the form `parameterName is Type`" and narrows the
  argument when it returns true
  ([Narrowing, type predicates](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#using-type-predicates)).
  The predicate's body is not checked against the type it claims, so a
  predicate is only as sound as its hand-written checks. The api client's
  `require*` helpers are the same idea in throwing form.

### 5.2 Hand-written parsers vs a validation library

| | Hand-written (today) | [zod](https://zod.dev/) 4.6.7 (2026-10-12) | [valibot](https://valibot.dev/guides/introduction/) 1.6.0 (2026-12-04) | [arktype](https://arktype.io/docs/intro/your-first-type) 3.0.7 (2026-12-14) |
|---|---|---|---|---|
| Runtime deps | none | none ("Zero external dependencies") | none ("Valibot has no dependencies") | none (npm metadata) |
| Bundle | only what is written | "2kb core bundle (gzipped)"; [zod/mini](https://zod.dev/packages/mini): 4.0 kb vs 13.1 kb gzipped for a 3-field object | "starting at less than 700 bytes" | not stated on its docs page |
| Type from schema | the interface is written separately | `z.infer<typeof S>` | `v.InferOutput<typeof S>` | `T.infer` |
| TS requirement | the repo's | "tested against TypeScript v5.5 and later" | not stated | not stated |

- The api client's `CLAUDE.md` says **"No dependencies, runtime or dev."**
  Adopting any of the three breaks that rule. The parsers it would replace
  already exist and are tested *(judgement)*.
- What a library would buy is one declaration for both the type and the check,
  instead of an interface plus a parser that must agree. With golden files (A)
  feeding the parser tests, a disagreement already fails a test *(judgement)*.
- If a library is ever adopted, valibot or zod/mini have the smallest
  documented footprint. Nothing here argues for that now.

## 6. Recommendation for this repo and one maintainer

Everything in this section is *(judgement)*, built on the sourced and verified
facts above. Ranked by value for effort:

1. **Type each `*_json()` helper's return as a `TypedDict`** in the module
   that owns the helper (core or api), using `NotRequired` for
   conditionally-present members. Widen any `dict[str, object]` consumers to
   `Mapping[str, object]`. Stdlib only, zero runtime change, so local, staging
   and prod behave identically. Can go one module per PR.
   *Tradeoff:* the `TypedDict`s are a second statement of the field list
   beside the dataclass. mypy checks the builder against both, so they cannot
   silently disagree. Wire keys stay camelCase because they are the wire
   format.
2. **Type the `changes`/`updates` dicts in core as `total=False` `TypedDict`s**
   and delete the 12 `# type: ignore[arg-type]` in `insolvia_core/src` (and
   most of the 21 in its tests). Same cost profile as 1.
3. **Shared response goldens (approach A).** The api's route tests write
   bodies to committed JSON (regenerated under an env var, as the form goldens
   already are). `packages/insolvia_api_client` tests read those files and run
   them through the real parsers. This keeps "no codegen" and "no
   dependencies", runs with a bare `pytest` / `npm test` on a laptop, and
   closes the copied-literal gap ADR 0008 relies on. It also needs
   `index.test.ts`'s header and the client README updated, since the literals
   stop being the authority.
   *Tradeoff:* the TS tests read a file from outside their package, a
   cross-area coupling the repo does not have today. Put the goldens where
   both CI jobs check out (one repo, so both do).
4. **Replace `as T` in `apps/insolvia_admin/src/api/client.ts`** with
   per-route parsers in the api client's `require*` style. Six routes, no
   dependency.
5. **Optional, later: a JSON Schema snapshot (approach B)** generated from the
   step-1 `TypedDict`s with pydantic's `TypeAdapter`, in a dev-only test. Do it
   the day the README's OpenAPI revisit happens. It is the smallest step
   towards a published spec, and pydantic is already in the dev venv.

**Not recommended**, each for a stated reason: pydantic/msgspec models in the
request path (a new runtime dependency and an import cost on the Lambda to
replace helpers that step 1 already types); Flask OpenAPI extensions (route
rewrites or a second model layer, § 3.3); openapi-typescript codegen (breaks
the recorded decision, is in maintenance mode, and still needs the runtime
parsers); Pact (built for team coordination, § 4); zod/valibot/arktype (break
the client's no-dependency rule to replace working parsers).

**Environments.** Steps 1, 2 and 4 are type-level or client-side and change no
runtime behaviour on local, staging or prod. Step 3 is unit tier only (ADR
0021): it runs locally and in the PR checks, and touches no deployed
environment.

**Where it lands, if adopted:** the client's `README.md` § "Why hand-written"
and `CLAUDE.md` (the authority moves from literals to goldens), the header of
`index.test.ts`, and the `services/api` / `insolvia_core` `CLAUDE.md`s for the
"helpers return a `TypedDict`" rule. Reversing "no codegen" would need an ADR;
nothing above does.
