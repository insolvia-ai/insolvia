// What the generated validators add to the client: a response body is checked
// against services/api/openapi.json before the app sees it. The conventions
// are index.test.ts's: a stubbed fetch, an obviously fake token, the client
// imported by package name. This repo is public.
import { describe, expect, test } from 'vitest';

import { ApiException, InsolviaApiClient } from '@insolvia-ai/api-client';

const BASE_URL = 'http://localhost:8080';
const CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';

const DEBTOR = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  case_id: CASE_ID,
  filing_role: 'debtor_1',
  created_at: '2026-08-05T09:15:00.123456Z',
  updated_at: '2026-08-05T09:15:00.123456Z',
  name: { given: 'Ada', surname: 'Lovelace' },
  provenance: {
    'name.given': { source: 'staff_typed' },
    'name.surname': {
      source: 'ai_extracted',
      document_id: 'd1',
      extraction_id: 'x1',
      confidence: 0.9,
      locator: { page: 2 },
    },
  },
};

function clientAnswering(status: number, body: string): InsolviaApiClient {
  return new InsolviaApiClient(BASE_URL, {
    fetch: () => Promise.resolve(new Response(body, { status })),
    accessToken: () => 'test-access-token',
  });
}

async function failure(call: Promise<unknown>): Promise<ApiException> {
  const error: unknown = await call.then(
    () => undefined,
    (cause: unknown) => cause,
  );
  if (!(error instanceof ApiException))
    throw new Error(`expected an ApiException, got ${String(error)}`);
  return error;
}

describe('response validation', () => {
  test('a valid body comes back whole — provenance map and unknown keys included', async () => {
    // A typed map (`additionalProperties: {$ref}`) once generated as a
    // key-stripping `v.object({})`; every provenance entry arrived empty.
    const body = { debtors: [{ ...DEBTOR, added_by_a_newer_server: true }] };
    const debtors = await clientAnswering(200, JSON.stringify(body)).listDebtors(CASE_ID);

    expect(debtors).toEqual(body.debtors);
  });

  test('a body the spec rejects fails the call, naming the path and not the value', async () => {
    const body = { debtors: [{ ...DEBTOR, filing_role: 'Ada Lovelace' }] };
    const error = await failure(clientAnswering(200, JSON.stringify(body)).listDebtors(CASE_ID));

    expect(error.statusCode).toBe(200);
    expect(error.message).toContain('"debtors.0.filing_role"');
    expect(error.message).not.toContain('Ada Lovelace');
  });

  test('a missing required field fails the call', async () => {
    const { id: _id, ...withoutId } = DEBTOR;
    const error = await failure(
      clientAnswering(200, JSON.stringify({ debtors: [withoutId] })).listDebtors(CASE_ID),
    );

    expect(error.message).toContain('"debtors.0.id"');
  });

  test('a success status with a body that is not JSON fails the call', async () => {
    const error = await failure(clientAnswering(200, '<html>gateway</html>').listDebtors(CASE_ID));

    expect(error.message).toBe('response body was not valid JSON');
  });

  test('an unexpected status is an API error, not a validation failure', async () => {
    const error = await failure(
      clientAnswering(500, JSON.stringify({ error: 'Internal', message: 'boom' })).listDebtors(
        CASE_ID,
      ),
    );

    expect(error.statusCode).toBe(500);
    expect(error.message).toBe('Internal: boom');
  });
});
