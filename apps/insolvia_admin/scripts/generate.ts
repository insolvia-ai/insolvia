// Writes src/api/generated/valibot.gen.ts from services/admin's committed
// OpenAPI spec: a valibot schema per component. src/api/client.ts validates
// every response with them and derives its types from them, so a type and its
// runtime check cannot disagree. The same toolchain as the app's client —
// packages/insolvia_api_client/README.md says why it was chosen.
// `--check` generates into a temporary folder and fails when the committed
// copy differs, so a spec change without a regeneration is red.
//
//   npm run generate          (in apps/insolvia_admin)
//   npm run generate:check
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@hey-api/openapi-ts';

const root = join(import.meta.dirname, '..');
const spec = join(root, '../../services/admin/openapi.json');
const committed = join(root, 'src/api/generated');
const check = process.argv.includes('--check');
const out = check ? mkdtempSync(join(tmpdir(), 'admin-client-gen-')) : committed;

await createClient({
  input: JSON.parse(readFileSync(spec, 'utf8')),
  logs: { level: 'silent' },
  output: { path: out, indexFile: false },
  plugins: [{ name: 'valibot', definitions: true, requests: false, responses: false, metadata: false }],
});

// hey-api 0.99.0 emits a key-stripping `v.object({})` for a map of a $ref
// (the app client's generate.ts works around it); no admin schema has one.
if (readFileSync(join(out, 'valibot.gen.ts'), 'utf8').includes('v.object({})')) {
  throw new Error('generated a key-stripping v.object({}) — see packages/insolvia_api_client/scripts/generate.ts');
}

if (check) {
  const files = (dir: string) => readdirSync(dir).sort();
  const stale =
    files(out).join() !== files(committed).join() ||
    files(out).some((f) => readFileSync(join(out, f), 'utf8') !== readFileSync(join(committed, f), 'utf8'));
  rmSync(out, { recursive: true });
  if (stale) {
    console.error('src/api/generated/ is stale against services/admin/openapi.json — run `npm run generate` in apps/insolvia_admin.');
    process.exit(1);
  }
}
