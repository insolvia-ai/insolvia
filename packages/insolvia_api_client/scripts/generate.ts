// Writes src/generated/valibot.gen.ts from services/api's committed OpenAPI
// spec: a valibot schema per component and per operation response. The
// client validates every response with them, and models.ts derives every
// public type from them (`v.InferOutput`), so a type and its runtime check
// cannot disagree. `--check` generates into a temporary folder and fails when the
// committed copy differs, so a spec change without a regeneration is red.
//
//   npm run generate --workspace @insolvia-ai/api-client
//   npm run generate:check --workspace @insolvia-ai/api-client
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@hey-api/openapi-ts';
import { SPEC_ENUM_MAPS, SPEC_ENUMS } from '../src/enums.ts';

const root = join(import.meta.dirname, '..');
const spec = join(root, '../../services/api/openapi.json');
const committed = join(root, 'src/generated');
const check = process.argv.includes('--check');
const out = check ? mkdtempSync(join(tmpdir(), 'api-client-gen-')) : committed;

type Json = Record<string, unknown>;
const document = JSON.parse(readFileSync(spec, 'utf8')) as { components: { schemas: Json } };

/** The spec's schema for `Schema.field`; fails on a path that is not there. */
function field(path: string): Json {
  const [schema, name] = path.split('.') as [string, string];
  const properties = (document.components.schemas[schema] as Json | undefined)?.properties as
    Record<string, Json> | undefined;
  const found = properties?.[name];
  if (found === undefined)
    throw new Error(`src/enums.ts names ${path}, which the spec does not have`);
  return found;
}

/** The non-null branch of a nullable field, else the field itself. */
function nonNull(schema: Json): Json {
  const branches = schema.anyOf as Json[] | undefined;
  return branches?.find((branch) => branch.type !== 'null') ?? schema;
}

// Narrow the fields src/enums.ts names; see that file for why.
for (const [path, values] of Object.entries(SPEC_ENUMS)) {
  const outer = nonNull(field(path));
  const target = outer.type === 'array' ? (outer.items as Json) : outer;
  if (target.enum !== undefined)
    throw new Error(`${path} is already an enum in the spec: drop it from src/enums.ts`);
  target.enum = [...values];
}
for (const [path, { keys, values, missing }] of Object.entries(SPEC_ENUM_MAPS)) {
  const target = nonNull(field(path));
  delete target.additionalProperties;
  target.properties = Object.fromEntries(
    keys.map((key) => [key, { type: 'string', enum: [...values], default: missing }]),
  );
}

await createClient({
  input: document,
  logs: { level: 'silent' },
  output: { path: out, indexFile: false },
  plugins: [
    // Every named schema, and every operation's request and success response.
    // The request validators are not run (the server validates what it is
    // sent); they exist so a request body's type keeps its `writeOnly`
    // fields, which hey-api leaves out of the shared schema and puts on a
    // `…Writable` variant.
    {
      name: 'valibot',
      requests: true,
      responses: true,
      definitions: true,
      metadata: false,
      $resolvers: {
        // shortcut: hey-api 0.99.0 ignores `additionalProperties: {$ref}` (it
        // tests for `.type`, which a $ref lacks) and emits `v.object({})`,
        // which strips every key — every provenance map would arrive empty.
        // Drop this once hey-api handles it; the assertion after generation catches it.
        object(ctx) {
          const extra = ctx.schema.additionalProperties;
          if (extra !== undefined && extra.type === undefined && extra.$ref !== undefined) {
            ctx.nodes.additionalProperties = (inner) => {
              const result = inner.walk(extra, { path: inner.path, plugin: inner.plugin });
              inner._childResults.push(result);
              return inner.pipes.toNode(result.pipes, inner.plugin);
            };
          }
          return undefined;
        },
      },
    },
  ],
});

// `v.object({})` strips every key: the shape the bug above produces. No schema
// in the spec is a closed empty object, so any occurrence is that bug back.
if (readFileSync(join(out, 'valibot.gen.ts'), 'utf8').includes('v.object({})')) {
  throw new Error(
    'generated a key-stripping v.object({}) — see the object resolver in generate.ts',
  );
}

if (check) {
  const files = (dir: string) => readdirSync(dir).sort();
  const stale =
    files(out).join() !== files(committed).join() ||
    files(out).some(
      (f) => readFileSync(join(out, f), 'utf8') !== readFileSync(join(committed, f), 'utf8'),
    );
  rmSync(out, { recursive: true });
  if (stale) {
    console.error(
      'src/generated/ is stale against services/api/openapi.json — run `npm run generate --workspace @insolvia-ai/api-client`.',
    );
    process.exit(1);
  }
}
