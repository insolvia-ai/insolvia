// The client's behaviour against a stubbed transport: the paths, methods,
// headers and bodies it sends, the errors it maps, and the objects it hands
// back. The response SHAPES are services/api/openapi.json's — the client
// validates every response with the validators generated from it
// (src/generated/, see README.md) — so a fixture here must be a body the spec
// allows; one the spec rejects fails the call, which validation.test.ts pins.
//
// No real credentials appear here — this repo is public. The access token is
// the literal string `test-access-token`; the client treats it as opaque and
// never parses it, so a real JWT would buy nothing but risk.
//
// The transport is a stubbed `fetch` — no network, no test server — so every
// assertion here is about the bytes this client sends and the objects it
// builds from the bytes it is given.
//
// The client is imported by package name rather than by relative path: that
// is the specifier the export map in package.json publishes, so the test
// exercises what a consumer actually resolves.
import { describe, expect, test } from 'vitest';

import {
  ApiException,
  ApiReauthenticationRequiredException,
  ApiUnauthorizedException,
  ApiValidationException,
  BUSINESS_TYPES,
  CASE_COLLECTIONS,
  CASE_STATUSES,
  CASE_TRANSITIONS,
  EXEMPTION_SETS,
  CLAIM_CLASSES,
  CONTRACT_LEASE_INTENTIONS,
  DEBT_CHARACTERS,
  ESTIMATED_CREDITORS_BANDS,
  ESTIMATED_DOLLAR_BANDS,
  EXCLUDED_INCOME_CATEGORIES,
  FEE_HANDLING,
  FILING_PROFESSIONAL_ROLES,
  INCOME_LINE_CATEGORIES,
  INTENTIONS,
  MARITAL_FILING_STATUSES,
  MEANS_TEST_FORMS,
  MEANS_TEST_OUTCOMES,
  OTHER_INCOME_CATEGORIES,
  PLAN_CLASSES,
  PLAN_PAYMENT_SOURCES,
  PRESUMPTION_EXEMPTIONS,
  PROSPECT_STAGES,
  QUESTIONNAIRE_SECTION_IDS,
  PROVENANCE_SOURCES,
  SECURED_PAYMENT_BUCKETS,
  SECURED_TREATMENTS,
  SMALL_BUSINESS_STATUSES,
  UNSECURED_TREATMENTS,
  SOFA_ENTRY_TYPES,
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_KINDS,
  DOCUMENT_STATUSES,
  InsolviaApiClient,
  MAX_DOCUMENT_BYTE_SIZE,
  isDocumentContentType,
  isDocumentKind,
  isFiledStatus,
  isUploadIncomplete,
  libraryProvenance,
  permits,
  revisedProvenance,
  staffTypedProvenance,
  submittedAtUtc,
} from '@insolvia-ai/api-client';
import type {
  Debtor,
  FetchLike,
  FirmClient,
  LibraryCreditor,
  PutDebtorRequest,
  WaitlistSubmission,
} from '@insolvia-ai/api-client';

/**
 * An obviously-fake stand-in for a Cognito access token. This repo is public:
 * nothing here may resemble a real credential, and a real JWT is not needed —
 * the client treats the token as an opaque string and never parses it.
 */
const ACCESS_TOKEN = 'test-access-token';

// Obviously-fake identity values for the firm suites at the end of this file.
const BASE_URL = 'https://staging-api.insolvia.ai';
const SUBJECT = 'a11c0000-0000-4000-8000-00000000a11c';
const USERNAME = '11111111-2222-3333-4444-555555555555';
const CLIENT_ID = 'exampleappclientid000000';
// A firm client's id (ADR 0022) — not to be confused with the Cognito app
// client id above.
const CLIENT_ID_1 = 'c1100000-0000-4000-8000-0000000c11a0';

/** What the stub captured about a request, flattened for assertions. */
interface SeenRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: Headers;
  readonly body: string;
  /**
   * The body exactly as it was handed to `fetch`, undecoded. `body` above
   * flattens a non-string to `''`, which is right for every JSON endpoint and
   * useless for the presigned upload, whose body is the `Blob` itself.
   */
  readonly rawBody: RequestInit['body'];
}

/**
 * A `fetch` stub that records what it was called with. `lastRequest()`
 * throws rather than handing back `undefined`, so assertions never need a
 * non-null assertion to reach the captured request.
 *
 * `callCount()` exists for the assertion that matters most on the protected
 * path: that a call with no token never reaches the transport at all.
 *
 * `requests()` exposes the whole sequence, for the multi-request upload
 * sequence where the ORDER is part of the contract.
 */
function stubFetch(respond: (seen: SeenRequest) => Response): {
  fetch: FetchLike;
  lastRequest: () => SeenRequest;
  requests: () => readonly SeenRequest[];
  callCount: () => number;
} {
  const requests: SeenRequest[] = [];
  return {
    fetch: (input, init) => {
      const seen: SeenRequest = {
        method: init?.method ?? 'GET',
        url: input,
        headers: new Headers(init?.headers),
        body: typeof init?.body === 'string' ? init.body : '',
        rawBody: init?.body,
      };
      requests.push(seen);
      return Promise.resolve(respond(seen));
    },
    lastRequest: () => {
      const seen = requests.at(-1);
      if (seen === undefined) {
        throw new Error('the client made no request');
      }
      return seen;
    },
    requests: () => requests,
    callCount: () => requests.length,
  };
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Resolves to whatever `call` rejected with; fails the test if it resolves. */
async function rejection(call: Promise<unknown>): Promise<unknown> {
  try {
    await call;
  } catch (error) {
    return error;
  }
  throw new Error('expected the call to reject, but it resolved');
}

function asApiException(error: unknown): ApiException {
  if (error instanceof ApiException) {
    return error;
  }
  throw new Error(`expected an ApiException, got: ${String(error)}`);
}

function asApiValidationException(error: unknown): ApiValidationException {
  if (error instanceof ApiValidationException) {
    return error;
  }
  throw new Error(`expected an ApiValidationException, got: ${String(error)}`);
}

function asApiUnauthorizedException(error: unknown): ApiUnauthorizedException {
  if (error instanceof ApiUnauthorizedException) {
    return error;
  }
  throw new Error(`expected an ApiUnauthorizedException, got: ${String(error)}`);
}

describe('health', () => {
  test('GETs /health and maps the four contract fields', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          status: 'ok',
          service: 'insolvia-api',
          version: '0.1.0',
          environment: 'staging',
        },
        200,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const status = await client.health();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe('http://localhost:8080/health');
    expect(status.status).toBe('ok');
    expect(status.service).toBe('insolvia-api');
    expect(status.version).toBe('0.1.0');
    expect(status.environment).toBe('staging');
  });

  test('a trailing slash on baseUrl does not double the path', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          status: 'ok',
          service: 'insolvia-api',
          version: '0.1.0',
          environment: 'local',
        },
        200,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080/', { fetch: stub.fetch });

    await client.health();

    expect(new URL(stub.lastRequest().url).pathname).toBe('/health');
  });
});

describe('joinWaitlist', () => {
  const submission: WaitlistSubmission = {
    name: 'Ada Lovelace',
    firm: 'Lovelace Law LLC',
    email: 'ada@lovelace.law',
  };

  test('POSTs /v1/waitlist as JSON and maps the 201 confirmation', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          id: '0b1e9a4e-8c1f-4a7e-9c39-b1c5b7d9f2a1',
          submittedAt: '2026-07-23T09:15:00.123Z',
        },
        201,
      ),
    );
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
    });

    const confirmation = await client.joinWaitlist(submission);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe('https://staging-api.insolvia.ai/v1/waitlist');
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
    const body = JSON.parse(seen.body) as Record<string, unknown>;
    expect(body).toEqual({
      name: 'Ada Lovelace',
      firm: 'Lovelace Law LLC',
      email: 'ada@lovelace.law',
    });
    // Optional fields are omitted when absent, not sent as null/"".
    expect('currentSoftware' in body).toBe(false);
    expect('message' in body).toBe(false);
    expect('host' in body).toBe(false);

    expect(confirmation.id).toBe('0b1e9a4e-8c1f-4a7e-9c39-b1c5b7d9f2a1');
    expect(confirmation.submittedAt).toBe('2026-07-23T09:15:00.123Z');
    // `Date.UTC`'s month is zero-based: 6 is July.
    expect(submittedAtUtc(confirmation).getTime()).toBe(Date.UTC(2026, 6, 23, 9, 15, 0, 123));
  });

  test('an explicit undefined optional field is omitted, not sent as null', async () => {
    // The reason the optional fields are typed `string | undefined`: callers
    // hand this
    // client `string | undefined` values straight out of a form. Absent and
    // explicitly-undefined must produce the same wire body.
    const stub = stubFetch(() =>
      jsonResponse({ id: 'x', submittedAt: '2026-07-23T00:00:00.000Z' }, 201),
    );
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    await client.joinWaitlist({
      name: 'Ada Lovelace',
      firm: 'Lovelace Law LLC',
      email: 'ada@lovelace.law',
      currentSoftware: undefined,
      message: undefined,
      host: undefined,
    });

    const body = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    expect(body).toEqual({
      name: 'Ada Lovelace',
      firm: 'Lovelace Law LLC',
      email: 'ada@lovelace.law',
    });
    expect('currentSoftware' in body).toBe(false);
    expect('message' in body).toBe(false);
    expect('host' in body).toBe(false);
  });

  test('sends optional fields under their exact wire names when set', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ id: 'x', submittedAt: '2026-07-23T00:00:00.000Z' }, 201),
    );
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    await client.joinWaitlist({
      name: 'Ada Lovelace',
      firm: 'Lovelace Law LLC',
      email: 'ada@lovelace.law',
      currentSoftware: 'Best Case',
      message: 'Interested in the desktop app.',
      host: 'www.insolvia.ai',
    });

    const sentBody = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    expect(sentBody.currentSoftware).toBe('Best Case');
    expect(sentBody.message).toBe('Interested in the desktop app.');
    expect(sentBody.host).toBe('www.insolvia.ai');
  });

  test('maps a 400 {"error","fields"} body to ApiValidationException carrying the per-field messages verbatim', async () => {
    // Exact shape produced by app_factory's FieldValidationError handler.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: {
            name: 'Please tell us your name.',
            email: "That doesn't look like a valid email address.",
          },
        },
        400,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiValidationException(await rejection(client.joinWaitlist(submission)));

    expect(error.statusCode).toBe(400);
    expect(error.fields).toEqual({
      name: 'Please tell us your name.',
      email: "That doesn't look like a valid email address.",
    });
  });

  test('a 400 without "fields" is a plain ApiException, not a validation one', async () => {
    // Shape produced by the non-field ValidationError handler.
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ValidationError', message: 'request body must be a JSON object' },
        400,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiException(await rejection(client.joinWaitlist(submission)));

    expect(error.statusCode).toBe(400);
    expect(error).not.toBeInstanceOf(ApiValidationException);
  });

  test('maps a 500 to ApiException with the status and raw body', async () => {
    // Exact shape produced by the catch-all Exception handler.
    const body = JSON.stringify({ error: 'InternalError', message: 'request failed' });
    const stub = stubFetch(() => new Response(body, { status: 500 }));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiException(await rejection(client.joinWaitlist(submission)));

    expect(error.statusCode).toBe(500);
    expect(error.body).toBe(body);
    expect(error.message).toContain('InternalError');
  });

  test('a success status with a malformed JSON body throws ApiException', async () => {
    const stub = stubFetch(() => new Response('<html>gateway timeout</html>', { status: 201 }));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiException(await rejection(client.joinWaitlist(submission)));

    expect(error.message).toContain('not valid JSON');
  });

  test('a non-2xx with an unparseable body still throws ApiException', async () => {
    const stub = stubFetch(() => new Response('Bad Gateway', { status: 502 }));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiException(await rejection(client.joinWaitlist(submission)));

    expect(error.statusCode).toBe(502);
    expect(error.body).toBe('Bad Gateway');
  });

  test('transport failures propagate untouched (no ApiException wrapping)', async () => {
    // `fetch` rejects with a TypeError on a network-level failure, and it
    // reaches the caller as-is: "the network is down" stays distinguishable
    // from "the API rejected this" by type alone.
    const transportFailure = new TypeError('Connection refused');
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: () => Promise.reject(transportFailure),
    });

    const error = await rejection(client.joinWaitlist(submission));

    expect(error).toBe(transportFailure);
    expect(error).not.toBeInstanceOf(ApiException);
  });
});

describe('me', () => {
  // Pinned against services/api/src/insolvia_api/api/routes/me.py, which
  // returns {"subject", "username", "clientId", "scopes", "expiresAt"} —
  // snake_case, unlike the waitlist endpoints. The path is /v1/me, not /me.
  const IDENTITY = {
    subject: '9f1c2d3e-4a5b-6c7d-8e9f-0a1b2c3d4e5f',
    username: '1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d',
    clientId: 'test-app-client-id',
    scopes: ['aws.cognito.signin.user.admin'],
    expiresAt: 1785312000,
  };

  test('GETs /v1/me with a bearer token and maps every contract field', async () => {
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const principal = await client.me();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe('https://staging-api.insolvia.ai/v1/me');
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('accept')).toBe('application/json');
    // A GET carries no body and must not announce a content type.
    expect(seen.body).toBe('');
    expect(seen.headers.has('content-type')).toBe(false);

    expect(principal.subject).toBe('9f1c2d3e-4a5b-6c7d-8e9f-0a1b2c3d4e5f');
    expect(principal.username).toBe('1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d');
    expect(principal.clientId).toBe('test-app-client-id');
    expect(principal.scopes).toEqual(['aws.cognito.signin.user.admin']);
    expect(principal.expiresAt).toBe(1785312000);
  });

  test('a trailing slash on baseUrl does not double the path', async () => {
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    const client = new InsolviaApiClient('http://localhost:8080/', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.me();

    expect(new URL(stub.lastRequest().url).pathname).toBe('/v1/me');
  });

  test('null username and expiresAt survive as null, not undefined', async () => {
    // Principal.username and .expiresAt are `str | None` / `int | None`
    // server-side, so jsonify really can emit null. The model mirrors the
    // wire rather than smoothing null into undefined.
    const stub = stubFetch(() =>
      jsonResponse({ ...IDENTITY, username: null, expiresAt: null }, 200),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const principal = await client.me();

    expect(principal.username).toBeNull();
    expect(principal.expiresAt).toBeNull();
  });

  test('an empty scopes array is preserved', async () => {
    const stub = stubFetch(() => jsonResponse({ ...IDENTITY, scopes: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    expect((await client.me()).scopes).toEqual([]);
  });

  test('awaits an async token provider', async () => {
    // Native secure storage is async; an in-memory store is not. Both work,
    // because the client awaits either.
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => Promise.resolve(ACCESS_TOKEN),
    });

    await client.me();

    expect(stub.lastRequest().headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
  });

  test('consults the provider on every call, so a refreshed token is picked up', async () => {
    const tokens = ['test-access-token-first', 'test-access-token-second'];
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => tokens.shift(),
    });

    await client.me();
    expect(stub.lastRequest().headers.get('authorization')).toBe('Bearer test-access-token-first');

    await client.me();
    expect(stub.lastRequest().headers.get('authorization')).toBe('Bearer test-access-token-second');
  });

  test('a provider returning undefined throws ApiUnauthorizedException WITHOUT calling fetch', async () => {
    // The assertion that matters: no round trip. A request certain to be
    // rejected is not worth making, and the app gets the same exception type
    // it would get from a server 401.
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => undefined,
    });

    const error = asApiUnauthorizedException(await rejection(client.me()));

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
    expect(error.body).toBe('');
    expect(error.message).not.toContain(ACCESS_TOKEN);
  });

  test('an async provider resolving to undefined also throws without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => Promise.resolve(undefined),
    });

    const error = asApiUnauthorizedException(await rejection(client.me()));

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });

  test('an empty or blank token is treated as no token at all', async () => {
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    for (const blank of ['', '   ']) {
      const client = new InsolviaApiClient('http://localhost:8080', {
        fetch: stub.fetch,
        accessToken: () => blank,
      });

      expect(asApiUnauthorizedException(await rejection(client.me())).source).toBe('client');
    }
    expect(stub.callCount()).toBe(0);
  });

  test('no provider configured at all throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(await rejection(client.me()));

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });

  test('a server 401 maps to ApiUnauthorizedException carrying the status and raw body', async () => {
    // The exact single body every 401 gets — api/auth.py's UNAUTHORIZED_BODY.
    // The API deliberately never says which check failed.
    const body = JSON.stringify({ error: 'Unauthorized', message: 'authentication required' });
    const stub = stubFetch(() => new Response(body, { status: 401 }));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiUnauthorizedException(await rejection(client.me()));

    expect(stub.callCount()).toBe(1);
    expect(error.statusCode).toBe(401);
    expect(error.body).toBe(body);
    expect(error.source).toBe('server');
    expect(error.message).toContain('Unauthorized');
    expect(error.message).toContain('authentication required');
    // A token must never reach a message, and messages get logged.
    expect(error.message).not.toContain(ACCESS_TOKEN);
  });

  test('a 401 is still an ApiException, so existing catch blocks keep working', async () => {
    const stub = stubFetch(() => jsonResponse({ error: 'Unauthorized' }, 401));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await rejection(client.me());

    expect(error).toBeInstanceOf(ApiException);
    expect(error).toBeInstanceOf(ApiUnauthorizedException);
    expect(error).not.toBeInstanceOf(ApiValidationException);
  });

  test('a 401 with an unparseable body is still ApiUnauthorizedException', async () => {
    // An ALB or API Gateway can answer 401 with HTML the app never sees the
    // shape of. It still has to reach the refresh-or-redirect path.
    const stub = stubFetch(() => new Response('<html>401</html>', { status: 401 }));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiUnauthorizedException(await rejection(client.me()));

    expect(error.statusCode).toBe(401);
    expect(error.body).toBe('<html>401</html>');
  });

  test('status beats body shape: a 401 carrying "fields" is NOT a validation error', async () => {
    // Precedence, decided deliberately. Were the body to win, the app would
    // render field errors under a form instead of re-authenticating.
    const stub = stubFetch(() =>
      jsonResponse({ error: 'Unauthorized', fields: { token: 'expired' } }, 401),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiUnauthorizedException(await rejection(client.me()));

    expect(error).not.toBeInstanceOf(ApiValidationException);
    expect(error.source).toBe('server');
  });

  test('a non-401 failure on a protected call is a plain ApiException', async () => {
    // ApiUnauthorizedException must not swallow every protected-call failure.
    const stub = stubFetch(() =>
      jsonResponse({ error: 'InternalError', message: 'request failed' }, 500),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.me()));

    expect(error.statusCode).toBe(500);
    expect(error).not.toBeInstanceOf(ApiUnauthorizedException);
  });

  test('a 200 missing a contract field throws ApiException naming the field', async () => {
    const stub = stubFetch(() => {
      const { clientId: _omitted, ...withoutClientId } = IDENTITY;
      return jsonResponse(withoutClientId, 200);
    });
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.me()));

    expect(error.message).toContain('clientId');
  });

  test('a scopes array holding a non-string is rejected, not cast', async () => {
    const stub = stubFetch(() => jsonResponse({ ...IDENTITY, scopes: ['ok', 7] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    expect(asApiException(await rejection(client.me())).message).toContain('scopes');
  });

  test('a provider that throws propagates untouched', async () => {
    // Secure storage can fail. That is not a 401 — the caller must see the
    // real cause rather than a fabricated auth failure.
    const storageFailure = new Error('secure storage unavailable');
    const stub = stubFetch(() => jsonResponse(IDENTITY, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => {
        throw storageFailure;
      },
    });

    const error = await rejection(client.me());

    expect(error).toBe(storageFailure);
    expect(error).not.toBeInstanceOf(ApiException);
    expect(stub.callCount()).toBe(0);
  });
});

describe('createCase', () => {
  // Pinned against the shape this package's contract requires of
  // `POST /v1/cases`: request `{"chapter", "court", "division"}` (issue
  // #360 — a registry reference, never a typed district), 201 response is a
  // full Case whose `district` is the name the registry prints.
  const CASE = {
    id: 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b',
    createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    chapter: 7,
    district: 'Middle District of Florida',
    court: 'flmb',
    division: 'tampa',
    status: 'intake',
    createdAt: '2026-07-23T09:15:00.123Z',
    updatedAt: '2026-07-23T09:15:00.123Z',
  };

  test('POSTs /v1/cases with a bearer token and the request body, and maps the 201 Case', async () => {
    const stub = stubFetch(() => jsonResponse(CASE, 201));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const created = await client.createCase({
      chapter: 7,
      court: 'flmb',
      division: 'tampa',
      client_ids: [CLIENT_ID_1],
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe('https://staging-api.insolvia.ai/v1/cases');
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
    expect(JSON.parse(seen.body)).toEqual({
      chapter: 7,
      court: 'flmb',
      division: 'tampa',
      client_ids: [CLIENT_ID_1],
    });

    expect(created).toEqual({
      id: 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b',
      createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      chapter: 7,
      district: 'Middle District of Florida',
      court: 'flmb',
      division: 'tampa',
      status: 'intake',
      createdAt: '2026-07-23T09:15:00.123Z',
      updatedAt: '2026-07-23T09:15:00.123Z',
    });
  });

  test('a case written before the court registry has NO court key — absent, not null', async () => {
    // The legacy row: typed district, no reference. `'court' in case` is what
    // a screen writes to decide whether to ask for one.
    const { court: _court, division: _division, ...legacy } = CASE;
    const stub = stubFetch(() => jsonResponse({ ...legacy, district: 'NDCA' }, 201));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const created = await client.createCase({
      chapter: 7,
      court: 'flmb',
      division: 'tampa',
      client_ids: [CLIENT_ID_1],
    });

    expect(created.district).toBe('NDCA');
    expect('court' in created).toBe(false);
    expect('division' in created).toBe(false);
  });

  test('maps a 400 {"error","fields"} body to ApiValidationException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ValidationError', fields: { chapter: 'must be one of 7, 11, 12, 13' } },
        400,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiValidationException(
      await rejection(
        client.createCase({
          chapter: 7,
          court: 'flmb',
          division: 'tampa',
          client_ids: [CLIENT_ID_1],
        }),
      ),
    );

    expect(error.statusCode).toBe(400);
    expect(error.fields).toEqual({ chapter: 'must be one of 7, 11, 12, 13' });
  });

  test('maps a 400 {"error","message"} body (no "fields") to a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ValidationError', message: 'request body must be a JSON object' },
        400,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(
        client.createCase({
          chapter: 7,
          court: 'flmb',
          division: 'tampa',
          client_ids: [CLIENT_ID_1],
        }),
      ),
    );

    expect(error.statusCode).toBe(400);
    expect(error).not.toBeInstanceOf(ApiValidationException);
  });

  test('a server 401 maps to ApiUnauthorizedException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'Unauthorized', message: 'authentication required' }, 401),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiUnauthorizedException(
      await rejection(
        client.createCase({
          chapter: 7,
          court: 'flmb',
          division: 'tampa',
          client_ids: [CLIENT_ID_1],
        }),
      ),
    );

    expect(error.statusCode).toBe(401);
    expect(error.source).toBe('server');
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(CASE, 201));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(
        client.createCase({
          chapter: 7,
          court: 'flmb',
          division: 'tampa',
          client_ids: [CLIENT_ID_1],
        }),
      ),
    );

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('listCases', () => {
  const CASE_A = {
    id: 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b',
    createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    chapter: 7,
    district: 'D. Del.',
    status: 'intake',
    createdAt: '2026-07-23T09:15:00.123Z',
    updatedAt: '2026-07-23T09:15:00.123Z',
  };
  const CASE_B = {
    id: 'b4a2f0e1-5c3d-4e2f-8b6a-7d9f1e2a3b4c',
    createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    chapter: 13,
    district: 'N.D. Ga.',
    status: 'ready_to_file',
    createdAt: '2026-07-24T09:15:00.123Z',
    updatedAt: '2026-07-25T09:15:00.123Z',
  };

  test('GETs /v1/cases with no query string when limit/cursor are both omitted', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [CASE_A, CASE_B] }, 200));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const result = await client.listCases();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe('https://staging-api.insolvia.ai/v1/cases');
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');
    expect(seen.headers.has('content-type')).toBe(false);

    expect(result.cases).toEqual([CASE_A, CASE_B]);
    // Absent, not null, when there is no next page.
    expect('nextCursor' in result).toBe(false);
  });

  test('sends limit and cursor as query params when both are supplied', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.listCases({ limit: 25, cursor: 'opaque-cursor-value' });

    const url = new URL(stub.lastRequest().url);
    expect(url.pathname).toBe('/v1/cases');
    expect(url.searchParams.get('limit')).toBe('25');
    expect(url.searchParams.get('cursor')).toBe('opaque-cursor-value');
  });

  test('omits only the missing param when just one of limit/cursor is supplied', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.listCases({ limit: 10 });

    const url = new URL(stub.lastRequest().url);
    expect(url.searchParams.get('limit')).toBe('10');
    expect(url.searchParams.has('cursor')).toBe(false);
  });

  test('maps a present nextCursor through', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [CASE_A], nextCursor: 'next-page' }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const result = await client.listCases();

    expect(result.nextCursor).toBe('next-page');
  });

  test('an empty page is preserved as an empty array', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    expect((await client.listCases()).cases).toEqual([]);
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(await rejection(client.listCases()));

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });

  test('a server 401 maps to ApiUnauthorizedException', async () => {
    const stub = stubFetch(() => jsonResponse({ error: 'Unauthorized' }, 401));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiUnauthorizedException(await rejection(client.listCases()));

    expect(error.statusCode).toBe(401);
    expect(error.source).toBe('server');
  });
});

describe('getCase', () => {
  const CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const CASE = {
    id: CASE_ID,
    createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    chapter: 11,
    district: 'S.D.N.Y.',
    status: 'filed',
    createdAt: '2026-07-23T09:15:00.123Z',
    updatedAt: '2026-07-26T09:15:00.123Z',
  };

  test('GETs /v1/cases/{caseId} with a bearer token and maps the 200 Case', async () => {
    const stub = stubFetch(() => jsonResponse(CASE, 200));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const found = await client.getCase(CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`https://staging-api.insolvia.ai/v1/cases/${CASE_ID}`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(found).toEqual(CASE);
  });

  test('URL-encodes the caseId into the path', async () => {
    const stub = stubFetch(() => jsonResponse(CASE, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.getCase('id with spaces/slash');

    expect(new URL(stub.lastRequest().url).pathname).toBe('/v1/cases/id%20with%20spaces%2Fslash');
  });

  test('maps a 404 {"error","message"} body to a plain ApiException, not a special "missing" type', async () => {
    // The API returns this same shape whether the case does not exist or
    // exists but belongs to someone else — see getCase's doc comment. This
    // test only pins that a 404 stays a plain ApiException, not that it means
    // "does not exist".
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'case not found' }, 404),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.getCase(CASE_ID)));

    expect(error.statusCode).toBe(404);
    expect(error).not.toBeInstanceOf(ApiValidationException);
    expect(error).not.toBeInstanceOf(ApiUnauthorizedException);
    expect(error.message).toContain('NotFoundError');
    expect(error.message).toContain('case not found');
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(CASE, 200));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(await rejection(client.getCase(CASE_ID)));

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('updateCase', () => {
  const CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const UPDATED_CASE = {
    id: CASE_ID,
    createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    chapter: 13,
    district: 'D. Del.',
    status: 'ready_to_file',
    createdAt: '2026-07-23T09:15:00.123Z',
    updatedAt: '2026-07-27T10:00:00.000Z',
  };

  test('PATCHes /v1/cases/{caseId} sending only the supplied fields, and maps the 200 Case', async () => {
    const stub = stubFetch(() => jsonResponse(UPDATED_CASE, 200));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const updated = await client.updateCase(CASE_ID, { status: 'ready_to_file' });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PATCH');
    expect(seen.url).toBe(`https://staging-api.insolvia.ai/v1/cases/${CASE_ID}`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
    const body = JSON.parse(seen.body) as Record<string, unknown>;
    expect(body).toEqual({ status: 'ready_to_file' });
    expect('chapter' in body).toBe(false);
    expect('court' in body).toBe(false);
    expect('district' in body).toBe(false);

    expect(updated).toEqual(UPDATED_CASE);
  });

  test('sends multiple supplied fields together, under their exact wire names', async () => {
    const stub = stubFetch(() => jsonResponse(UPDATED_CASE, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.updateCase(CASE_ID, {
      chapter: 13,
      court: 'flmb',
      division: 'orlando',
    });

    // The court pair is two wire keys, sent together and never apart.
    const body = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    expect(body).toEqual({ chapter: 13, court: 'flmb', division: 'orlando' });
    expect('status' in body).toBe(false);
  });

  test('an explicit undefined field is omitted, not sent as null', async () => {
    const stub = stubFetch(() => jsonResponse(UPDATED_CASE, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.updateCase(CASE_ID, {
      status: 'ready_to_file',
      chapter: undefined,
      court: undefined,
    });

    const body = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    expect(body).toEqual({ status: 'ready_to_file' });
  });

  test('sends the deadline anchors as filed_at / meeting_341_at, null meaning clear', async () => {
    // Issue 14.6 / #358: the two dates the deadline engine counts from. An
    // explicit null is the ONE null this PATCH sends on purpose — it clears
    // the date and, server-side, the deadlines generated from it.
    const stub = stubFetch(() =>
      jsonResponse({ ...UPDATED_CASE, filedAt: '2026-03-02', meeting341At: '2026-04-07' }, 200),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const updated = await client.updateCase(CASE_ID, {
      filed_at: '2026-03-02',
      meeting_341_at: null,
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      filed_at: '2026-03-02',
      meeting_341_at: null,
    });
    expect(updated.filedAt).toBe('2026-03-02');
    expect(updated.meeting341At).toBe('2026-04-07');
    // And absent stays absent on a case that has neither.
    expect('filedAt' in UPDATED_CASE).toBe(false);
  });

  test('sends the 106C election as exemption_set, and maps it back as exemptionSet', async () => {
    // Issue #346: the election is a case-level field, written by this PATCH
    // and echoed by `case_json` under its camelCase name.
    const stub = stubFetch(() =>
      jsonResponse({ ...UPDATED_CASE, exemptionSet: 'state_and_federal_nonbankruptcy' }, 200),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const updated = await client.updateCase(CASE_ID, {
      exemption_set: 'state_and_federal_nonbankruptcy',
    });

    const body = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    expect(body).toEqual({ exemption_set: 'state_and_federal_nonbankruptcy' });
    expect(updated.exemptionSet).toBe('state_and_federal_nonbankruptcy');
  });

  test('a case with no election yet leaves exemptionSet absent, not null', async () => {
    const stub = stubFetch(() => jsonResponse(UPDATED_CASE, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const updated = await client.updateCase(CASE_ID, { status: 'ready_to_file' });

    expect('exemptionSet' in updated).toBe(false);
  });

  test('maps the opt-out refusal — a 400 keyed exemption_set — to ApiValidationException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: {
            exemption_set:
              'FL has opted out of the federal § 522(d) exemptions (Fla. Stat. § 222.20); the state scheme is the only answer.',
          },
        },
        400,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiValidationException(
      await rejection(client.updateCase(CASE_ID, { exemption_set: 'federal' })),
    );

    expect(error.statusCode).toBe(400);
    expect(Object.keys(error.fields)).toEqual(['exemption_set']);
  });

  test('maps a 400 {"error","fields"} body to ApiValidationException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: { status: 'must be one of intake, ready_to_file, filed' },
        },
        400,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiValidationException(
      await rejection(client.updateCase(CASE_ID, { status: 'filed' })),
    );

    expect(error.statusCode).toBe(400);
    expect(error.fields).toEqual({ status: 'must be one of intake, ready_to_file, filed' });
  });

  test('maps a 404 {"error","message"} body to a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'case not found' }, 404),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.updateCase(CASE_ID, { status: 'filed' })));

    expect(error.statusCode).toBe(404);
    expect(error).not.toBeInstanceOf(ApiValidationException);
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(UPDATED_CASE, 200));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.updateCase(CASE_ID, { status: 'filed' })),
    );

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

// ---------------------------------------------------------------------------
// Pipeline jobs. Pinned against services/api/.../routes/jobs.py and
// core/jobs.py (ADR 0018): the 202 on accept, `job_json`'s seven base fields,
// `failure`/`result` absent-unless-set, and the 503 that means the pipeline
// is not deployed yet.
// ---------------------------------------------------------------------------

describe('the pipeline job endpoints', () => {
  const JOB_CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const JOB_ID = 'e7f6d5c4-3b2a-4190-8f7e-6d5c4b3a2918';

  /** A freshly accepted job — the literal `job_json` the accept route returns. */
  const QUEUED_JOB = {
    id: JOB_ID,
    kind: 'echo',
    status: 'queued',
    createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    attempts: 0,
    createdAt: '2026-09-02T09:15:00.123Z',
    updatedAt: '2026-09-02T09:15:00.123Z',
  };

  test('POSTs /v1/cases/{caseId}/jobs with only the kind, and maps the 202 Job', async () => {
    const stub = stubFetch(() => jsonResponse(QUEUED_JOB, 202));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const accepted = await client.acceptCaseJob(JOB_CASE_ID, 'echo');

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${JOB_CASE_ID}/jobs`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
    expect(JSON.parse(seen.body)).toEqual({ kind: 'echo' });
    expect(accepted).toEqual(QUEUED_JOB);
    // Absent, not null — the wire omits them until they exist.
    expect('failure' in accepted).toBe(false);
    expect('result' in accepted).toBe(false);
  });

  test('GETs /v1/cases/{caseId}/jobs/{jobId} with every segment encoded, and maps a settled job', async () => {
    const succeeded = {
      ...QUEUED_JOB,
      status: 'succeeded',
      attempts: 1,
      updatedAt: '2026-09-02T09:16:40.000Z',
      result: { echo: JOB_ID },
    };
    const stub = stubFetch(() => jsonResponse(succeeded, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const job = await client.getCaseJob('id with spaces/slash', 'job/id');

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/id%20with%20spaces%2Fslash/jobs/job%2Fid`);
    expect(job).toEqual(succeeded);
  });

  test('maps a failed job with the preparer-safe failure block', async () => {
    const failed = {
      ...QUEUED_JOB,
      status: 'failed',
      attempts: 1,
      failure: { category: 'case_incomplete', message: 'The case has no debtor yet.' },
    };
    const stub = stubFetch(() => jsonResponse(failed, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const job = await client.getCaseJob(JOB_CASE_ID, JOB_ID);

    expect(job.status).toBe('failed');
    expect(job.failure).toEqual({
      category: 'case_incomplete',
      message: 'The case has no debtor yet.',
    });
  });

  test('a 400 on accept surfaces the per-field kind message', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ValidationError', fields: { kind: 'Kind must be one of echo.' } },
        400,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await client
      .acceptCaseJob(JOB_CASE_ID, 'not-a-kind' as never)
      .then(() => null)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiValidationException);
    expect((error as ApiValidationException).fields).toEqual({
      kind: 'Kind must be one of echo.',
    });
  });

  test('the 503 pipeline-not-deployed answer stays a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'PipelineUnavailable',
          message: 'job pipeline is not available in this deployment',
        },
        503,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await client
      .acceptCaseJob(JOB_CASE_ID, 'echo')
      .then(() => null)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).statusCode).toBe(503);
  });
});

// ---------------------------------------------------------------------------
// Assembled packets (issue #96). Pinned against services/api/.../routes/
// packets.py and core/packets.py: `packet_json`'s thirteen fields, the
// listing wrapper, the download-URL triple, and the case's pin fields that
// packet assembly writes (`case_json`'s formRevisions).
// ---------------------------------------------------------------------------

describe('the packet endpoints', () => {
  const PACKET_CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const PACKET_ID = 'b8c7d6e5-4f3a-4291-8a7b-6c5d4e3f2a1b';

  /** The literal `packet_json` the routes return. */
  const PACKET = {
    id: PACKET_ID,
    caseId: PACKET_CASE_ID,
    jobId: 'e7f6d5c4-3b2a-4190-8f7e-6d5c4b3a2918',
    fileName: 'chapter7-packet.zip',
    contentType: 'application/zip',
    byteSize: 1843200,
    sha256: 'f2ca1bb6c7e907d06dafe4687e579fce76b37e4e93b7605022da52e6ccc26fd2',
    formRevisions: { 'form/b101': '2024-06-22', 'form/b107': '2025-04-01' },
    constantsSetId: 'code/dollar-amounts@2025-04-01',
    creditorCount: 6,
    createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    createdAt: '2026-09-02T09:20:00.123Z',
    options: {
      draftWatermark: false,
      printDate: false,
      signaturePages: 'all',
      signElectronically: false,
      amendedOnly: false,
    },
  };

  test('accepts a packet_assembly job — the trigger is the jobs endpoint', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          id: 'e7f6d5c4-3b2a-4190-8f7e-6d5c4b3a2918',
          kind: 'packet_assembly',
          status: 'queued',
          createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
          attempts: 0,
          createdAt: '2026-09-02T09:15:00.123Z',
          updatedAt: '2026-09-02T09:15:00.123Z',
        },
        202,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const accepted = await client.acceptCaseJob(PACKET_CASE_ID, 'packet_assembly');

    expect(JSON.parse(stub.lastRequest().body)).toEqual({ kind: 'packet_assembly' });
    expect(accepted.kind).toBe('packet_assembly');
  });

  test('accepts a packet_assembly job with output options (issue 13.11)', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          id: 'e7f6d5c4-3b2a-4190-8f7e-6d5c4b3a2918',
          kind: 'packet_assembly',
          status: 'queued',
          createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
          attempts: 0,
          createdAt: '2026-09-02T09:15:00.123Z',
          updatedAt: '2026-09-02T09:15:00.123Z',
          options: {
            draftWatermark: true,
            printDate: false,
            signaturePages: 'all',
            signElectronically: false,
            amendedOnly: false,
            forms: ['b101', 'b106ab'],
          },
        },
        202,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const accepted = await client.acceptCaseJob(PACKET_CASE_ID, 'packet_assembly', {
      outputOptions: { draftWatermark: true, forms: ['b101', 'b106ab'] },
    });

    // Only the fields the caller set are sent — the omit-when-absent rule
    // applies to the nested options object too, not just the top level.
    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      kind: 'packet_assembly',
      options: { draftWatermark: true, forms: ['b101', 'b106ab'] },
    });
    expect(accepted.options).toEqual({
      draftWatermark: true,
      printDate: false,
      signaturePages: 'all',
      signElectronically: false,
      amendedOnly: false,
      forms: ['b101', 'b106ab'],
    });
  });

  test('amendedOnly (issue #370) is sent and echoed like any other option', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          id: 'e7f6d5c4-3b2a-4190-8f7e-6d5c4b3a2918',
          kind: 'packet_assembly',
          status: 'queued',
          createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
          attempts: 0,
          createdAt: '2026-09-02T09:15:00.123Z',
          updatedAt: '2026-09-02T09:15:00.123Z',
          options: {
            draftWatermark: false,
            printDate: false,
            signaturePages: 'all',
            signElectronically: false,
            amendedOnly: true,
          },
        },
        202,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const accepted = await client.acceptCaseJob(PACKET_CASE_ID, 'packet_assembly', {
      outputOptions: { amendedOnly: true },
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      kind: 'packet_assembly',
      options: { amendedOnly: true },
    });
    expect(accepted.options?.amendedOnly).toBe(true);
  });

  test('a job of a kind that does not take options never carries one', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          id: 'e7f6d5c4-3b2a-4190-8f7e-6d5c4b3a2918',
          kind: 'echo',
          status: 'queued',
          createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
          attempts: 0,
          createdAt: '2026-09-02T09:15:00.123Z',
          updatedAt: '2026-09-02T09:15:00.123Z',
        },
        202,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const accepted = await client.acceptCaseJob(PACKET_CASE_ID, 'echo');

    expect('options' in accepted).toBe(false);
  });

  test('accepts a petition_review job and maps its reviewed result verbatim', async () => {
    // The literal shape core/petition_review.py's worker returns — the AI
    // review's advisory report rides the generic Job.result, so the pin
    // lives here rather than in a dedicated decoder.
    const reviewed = {
      id: 'a1b2c3d4-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
      kind: 'petition_review',
      status: 'succeeded',
      createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      attempts: 1,
      createdAt: '2026-09-04T10:00:00.123Z',
      updatedAt: '2026-09-04T10:01:30.456Z',
      result: {
        outcome: 'reviewed',
        report: {
          packetId: '0f9e8d7c-6b5a-4432-8110-fedcba987654',
          packetSha256: 'f2ca1bb6c7e907d06dafe4687e579fce76b37e4e93b7605022da52e6ccc26fd2',
          model: 'claude-opus-5',
          findings: [
            {
              severity: 'high',
              category: 'consistency',
              form: 'form/b106i',
              line: '4_combined_monthly_income',
              message: 'Schedule I income disagrees with the SOFA income answers.',
            },
          ],
        },
      },
    };
    const stub = stubFetch(() => jsonResponse(reviewed, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const job = await client.getCaseJob(PACKET_CASE_ID, reviewed.id);

    expect(job.kind).toBe('petition_review');
    expect(job.result).toEqual(reviewed.result);
  });

  test('GETs /v1/cases/{caseId}/packets and maps the listing', async () => {
    const stub = stubFetch(() => jsonResponse({ packets: [PACKET] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const packets = await client.listCasePackets(PACKET_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${PACKET_CASE_ID}/packets`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(packets).toEqual([PACKET]);
  });

  test('GETs /v1/cases/{caseId}/packets/{packetId}/url with every segment encoded', async () => {
    const download = {
      url: 'https://bucket.s3.amazonaws.com/cases/x/packets/y?signature=abc',
      method: 'GET',
      expiresAt: '2026-09-02T09:25:00.123Z',
    };
    const stub = stubFetch(() => jsonResponse(download, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const minted = await client.getPacketUrl('id with spaces/slash', 'packet/id');

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(
      `${BASE_URL}/v1/cases/id%20with%20spaces%2Fslash/packets/packet%2Fid/url`,
    );
    expect(minted).toEqual(download);
  });

  test('a case pinned by assembly carries both pin fields', async () => {
    // The pins are `case_json`'s two optional fields (core/cases.py): absent
    // until packet assembly writes them, present verbatim afterwards —
    // assembly writes both in one operation (issue #99).
    const pinned = {
      id: PACKET_CASE_ID,
      createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      chapter: 7,
      district: 'M.D. Fla.',
      status: 'intake',
      createdAt: '2026-07-23T09:15:00.123Z',
      updatedAt: '2026-09-02T09:20:00.456Z',
      formRevisions: { 'form/b101': '2024-06-22' },
      constantsSetId: 'code/dollar-amounts@2025-04-01',
    };
    const stub = stubFetch(() => jsonResponse(pinned, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const found = await client.getCase(PACKET_CASE_ID);

    expect(found.formRevisions).toEqual({ 'form/b101': '2024-06-22' });
    expect(found.constantsSetId).toBe('code/dollar-amounts@2025-04-01');
  });

  test('an unpinned case leaves the pin fields absent, not null', async () => {
    const unpinned = {
      id: PACKET_CASE_ID,
      createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      chapter: 7,
      district: 'M.D. Fla.',
      status: 'intake',
      createdAt: '2026-07-23T09:15:00.123Z',
      updatedAt: '2026-07-23T09:15:00.123Z',
    };
    const stub = stubFetch(() => jsonResponse(unpinned, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const found = await client.getCase(PACKET_CASE_ID);

    expect('formRevisions' in found).toBe(false);
    expect('constantsSetId' in found).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The forms hub (issue 13.2 / #343). Pinned against
// services/api/.../routes/forms_hub.py and core/forms_hub.py.
// ---------------------------------------------------------------------------

describe('the forms hub endpoints', () => {
  const FORMS_CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';

  /** The literal `_form_summary_json` shape for one blocked, metric-less row. */
  const B101_ROW = {
    series: 'form/b101',
    form: 'b101',
    title: 'Voluntary Petition for Individuals Filing for Bankruptcy',
    officialNumber: 'B 101',
    problems: [{ source: 'debtors', message: 'The case has no Debtor 1 record.' }],
    openTaskCount: 0,
  };

  /** A clean row that carries a count metric. */
  const B106AB_ROW = {
    series: 'form/b106ab',
    form: 'b106ab',
    title: 'Schedule A/B: Property',
    officialNumber: 'B 106A/B',
    metric: { kind: 'count', value: '3' },
    problems: [],
    openTaskCount: 0,
  };

  /** A clean row that carries a dollar total. */
  const B106I_ROW = {
    series: 'form/b106i',
    form: 'b106i',
    title: 'Schedule I: Your Income',
    officialNumber: 'B 106I',
    metric: { kind: 'total', value: '2500.00' },
    problems: [],
    openTaskCount: 2,
  };

  test('GETs /v1/cases/{caseId}/forms and maps every row verbatim', async () => {
    const stub = stubFetch(() => jsonResponse({ forms: [B101_ROW, B106AB_ROW, B106I_ROW] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const forms = await client.listCaseForms(FORMS_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${FORMS_CASE_ID}/forms`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(forms).toEqual([B101_ROW, B106AB_ROW, B106I_ROW]);
  });

  test('a row with no metric omits the key, never sends null', async () => {
    const stub = stubFetch(() => jsonResponse({ forms: [B101_ROW] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const [row] = await client.listCaseForms(FORMS_CASE_ID);

    expect(row !== undefined && 'metric' in row).toBe(false);
  });

  const DEFAULT_OPTIONS = {
    draftWatermark: false,
    printDate: false,
    signaturePages: 'all',
    signElectronically: false,
    amendedOnly: false,
  };

  test('GETs /v1/cases/{caseId}/forms/{form}/preview with the form segment encoded', async () => {
    const preview = {
      url: 'https://bucket.s3.amazonaws.com/form-previews/x/y.pdf?signature=abc',
      method: 'GET',
      expiresAt: '2026-09-02T09:25:00.123Z',
      problems: [],
      options: DEFAULT_OPTIONS,
    };
    const stub = stubFetch(() => jsonResponse(preview, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const minted = await client.getCaseFormPreview('id with spaces/slash', 'b106ab');

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/id%20with%20spaces%2Fslash/forms/b106ab/preview`);
    expect(minted).toEqual(preview);
  });

  test('a blocked preview carries problems and omits the url fields', async () => {
    const blocked = {
      problems: [{ source: 'form/b101', message: 'Something is missing.' }],
      options: DEFAULT_OPTIONS,
    };
    const stub = stubFetch(() => jsonResponse(blocked, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const preview = await client.getCaseFormPreview(FORMS_CASE_ID, 'b101');

    expect(preview.problems).toEqual(blocked.problems);
    expect('url' in preview).toBe(false);
    expect('method' in preview).toBe(false);
    expect('expiresAt' in preview).toBe(false);
  });

  test('output options (issue 13.11) are sent as a query string, forms omitted', async () => {
    const preview = {
      url: 'https://bucket.s3.amazonaws.com/form-previews/x/y.pdf?signature=abc',
      method: 'GET',
      expiresAt: '2026-09-02T09:25:00.123Z',
      problems: [],
      options: { ...DEFAULT_OPTIONS, draftWatermark: true, signaturePages: 'only' },
    };
    const stub = stubFetch(() => jsonResponse(preview, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const minted = await client.getCaseFormPreview(FORMS_CASE_ID, 'b101', {
      draftWatermark: true,
      signaturePages: 'only',
    });

    const seen = stub.lastRequest();
    expect(seen.url).toBe(
      `${BASE_URL}/v1/cases/${FORMS_CASE_ID}/forms/b101/preview?draftWatermark=true&signaturePages=only`,
    );
    expect(minted.options).toEqual(preview.options);
  });

  test('amendedOnly (issue #370) is sent as a query param, unlike forms', async () => {
    // Unlike "forms", amendedOnly is NOT restricted to FormPreviewOptions'
    // Omit — the preview route accepts it (form_overlay.parse_output_options
    // is not gated by allow_forms for this key).
    const preview = {
      url: 'https://bucket.s3.amazonaws.com/form-previews/x/y.pdf?signature=abc',
      method: 'GET',
      expiresAt: '2026-09-02T09:25:00.123Z',
      problems: [],
      options: { ...DEFAULT_OPTIONS, amendedOnly: true },
    };
    const stub = stubFetch(() => jsonResponse(preview, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const minted = await client.getCaseFormPreview(FORMS_CASE_ID, 'b106d', {
      amendedOnly: true,
    });

    expect(stub.lastRequest().url).toBe(
      `${BASE_URL}/v1/cases/${FORMS_CASE_ID}/forms/b106d/preview?amendedOnly=true`,
    );
    expect(minted.options.amendedOnly).toBe(true);
  });

  test('no output options sends no query string at all', async () => {
    const preview = {
      url: 'https://x',
      method: 'GET',
      expiresAt: 'later',
      problems: [],
      options: DEFAULT_OPTIONS,
    };
    const stub = stubFetch(() => jsonResponse(preview, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.getCaseFormPreview(FORMS_CASE_ID, 'b101');

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${FORMS_CASE_ID}/forms/b101/preview`);
  });
});

// ---------------------------------------------------------------------------
// Documents. Pinned against services/api/.../routes/documents.py and
// core/documents.py: `document_json`'s eight fields, the `upload` block on the
// 201, the 204 on delete, and the 409 that means the bytes never arrived.
// ---------------------------------------------------------------------------

const DOC_CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
const DOCUMENT_ID = 'c5d3a1b2-6e4f-4a3b-9c8d-2e1f0a9b8c7d';

/** A pending record: the bytes are not known to have landed. */
const PENDING_DOCUMENT = {
  id: DOCUMENT_ID,
  caseId: DOC_CASE_ID,
  kind: 'bank_statement',
  fileName: 'statement-june.pdf',
  contentType: 'application/pdf',
  byteSize: 24,
  uploadedAt: '2026-07-28T11:02:03.456Z',
  status: 'pending',
  channel: 'staff',
  requestId: null,
};

/** The same record after completion: `stored`, with the size S3 counted. */
const STORED_DOCUMENT = { ...PENDING_DOCUMENT, status: 'stored', byteSize: 25 };

/**
 * The `upload` block. The URL is an obvious fake — no real bucket, no real
 * signature; this repo is public and a presigned URL is a bearer capability.
 */
const UPLOAD_BLOCK = {
  url: 'https://documents.example.invalid/cases/x/y?X-Amz-Signature=not-a-real-signature',
  method: 'PUT',
  headers: {
    'Content-Type': 'application/pdf',
    'x-amz-tagging': 'upload=unconfirmed',
  },
  expiresAt: '2026-07-28T11:17:03.456Z',
};

/** The bytes. `Blob.size` is what the client must declare — see uploadDocument. */
const FILE = new Blob(['%PDF-1.7 pretend bytes'], { type: 'application/pdf' });

function headerMap(headers: Headers): Record<string, string> {
  return Object.fromEntries(headers.entries());
}

describe('document model constants', () => {
  // The types are DERIVED from these arrays, so the arrays are the contract:
  // they are what a picker renders, and what the API's own allowlists say.
  test('kinds, content types and statuses match the API allowlists verbatim', () => {
    expect(DOCUMENT_KINDS).toEqual([
      'credit_report',
      'pay_stub',
      'bank_statement',
      'tax_return',
      'identification',
      'court_notice',
      'other',
    ]);
    expect(DOCUMENT_CONTENT_TYPES).toEqual([
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/heic',
      'image/tiff',
    ]);
    expect(DOCUMENT_STATUSES).toEqual(['pending', 'stored']);
    expect(MAX_DOCUMENT_BYTE_SIZE).toBe(50 * 1024 * 1024);
  });

  test('the narrowing guards accept members and refuse everything else', () => {
    // The point of the guards: a File.type is a plain string, and the caller
    // has to find out at the picker rather than from a 400.
    expect(isDocumentKind('pay_stub')).toBe(true);
    expect(isDocumentKind('PAY_STUB')).toBe(false);
    expect(isDocumentKind('mortgage')).toBe(false);
    expect(isDocumentContentType('image/heic')).toBe(true);
    // Refused server-side on purpose: script-bearing markup wearing an image
    // content type.
    expect(isDocumentContentType('image/svg+xml')).toBe(false);
    // Media types are case-insensitive, but the API signs the lowercased
    // spelling — sending anything else is an opaque signature failure.
    expect(isDocumentContentType('Application/PDF')).toBe(false);
    expect(isDocumentContentType('')).toBe(false);
  });
});

describe('createDocument', () => {
  test('POSTs /v1/cases/{caseId}/documents and maps the 201 {document, upload}', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ document: PENDING_DOCUMENT, upload: UPLOAD_BLOCK }, 201),
    );
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const created = await client.createDocument(DOC_CASE_ID, {
      kind: 'bank_statement',
      fileName: 'statement-june.pdf',
      contentType: 'application/pdf',
      byteSize: 24,
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`https://staging-api.insolvia.ai/v1/cases/${DOC_CASE_ID}/documents`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
    // All four fields, under their exact wire names, and nothing else — the
    // API refuses a `provenance` key outright.
    expect(JSON.parse(seen.body)).toEqual({
      kind: 'bank_statement',
      fileName: 'statement-june.pdf',
      contentType: 'application/pdf',
      byteSize: 24,
    });

    expect(created.document).toEqual(PENDING_DOCUMENT);
    expect(created.upload.url).toBe(UPLOAD_BLOCK.url);
    expect(created.upload.method).toBe('PUT');
    expect(created.upload.expiresAt).toBe('2026-07-28T11:17:03.456Z');
  });

  test('passes the upload headers through as an open map, keys and all', async () => {
    // THE REGRESSION THIS GUARDS. The server chooses which headers it signs.
    // A client that enumerated the three it knows would silently drop a fourth
    // added server-side, and every upload would 403 with nothing to explain it.
    const withAnExtraSignedHeader = {
      ...UPLOAD_BLOCK,
      headers: { ...UPLOAD_BLOCK.headers, 'x-amz-checksum-algorithm': 'CRC32' },
    };
    const stub = stubFetch(() =>
      jsonResponse({ document: PENDING_DOCUMENT, upload: withAnExtraSignedHeader }, 201),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const created = await client.createDocument(DOC_CASE_ID, {
      kind: 'other',
      fileName: 'scan.pdf',
      contentType: 'application/pdf',
      byteSize: 1,
    });

    expect(created.upload.headers).toEqual({
      'Content-Type': 'application/pdf',
      'x-amz-tagging': 'upload=unconfirmed',
      'x-amz-checksum-algorithm': 'CRC32',
    });
  });

  test('a non-string header value is rejected rather than stringified', async () => {
    // `String(undefined)` in a signed header is a 403 from S3 that looks like
    // nothing. Fail here, where the message names the field.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          document: PENDING_DOCUMENT,
          upload: { ...UPLOAD_BLOCK, headers: { 'Content-Type': 7 } },
        },
        201,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(
        client.createDocument(DOC_CASE_ID, {
          kind: 'other',
          fileName: 'scan.pdf',
          contentType: 'application/pdf',
          byteSize: 1,
        }),
      ),
    );

    expect(error.message).toContain('headers.Content-Type');
  });

  test('maps a 400 {"error","fields"} body to ApiValidationException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: { byteSize: 'A document must be 50 MB or smaller.' },
        },
        400,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiValidationException(
      await rejection(
        client.createDocument(DOC_CASE_ID, {
          kind: 'tax_return',
          fileName: 'return.pdf',
          contentType: 'application/pdf',
          byteSize: MAX_DOCUMENT_BYTE_SIZE + 1,
        }),
      ),
    );

    expect(error.statusCode).toBe(400);
    expect(error.fields).toEqual({ byteSize: 'A document must be 50 MB or smaller.' });
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ document: PENDING_DOCUMENT, upload: UPLOAD_BLOCK }, 201),
    );
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(
        client.createDocument(DOC_CASE_ID, {
          kind: 'other',
          fileName: 'scan.pdf',
          contentType: 'application/pdf',
          byteSize: 1,
        }),
      ),
    );

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('listDocuments', () => {
  test('GETs /v1/cases/{caseId}/documents and returns the array itself', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ documents: [STORED_DOCUMENT, PENDING_DOCUMENT] }, 200),
    );
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const documents = await client.listDocuments(DOC_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`https://staging-api.insolvia.ai/v1/cases/${DOC_CASE_ID}/documents`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');
    expect(seen.headers.has('content-type')).toBe(false);

    // Not paginated: no cursor, no result wrapper.
    expect(documents).toEqual([STORED_DOCUMENT, PENDING_DOCUMENT]);
  });

  test('pending documents survive the decode — they are not filtered out', async () => {
    // The API lists them deliberately: a row whose upload never finished is
    // the case's record of a file the user tried to add, and dropping it here
    // would leave them unable to see or retry it.
    const stub = stubFetch(() => jsonResponse({ documents: [PENDING_DOCUMENT] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const documents = await client.listDocuments(DOC_CASE_ID);

    expect(documents).toHaveLength(1);
    expect(documents[0]?.status).toBe('pending');
  });

  test('an empty case is an empty array', async () => {
    const stub = stubFetch(() => jsonResponse({ documents: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    expect(await client.listDocuments(DOC_CASE_ID)).toEqual([]);
  });

  test('an unknown status is rejected, not cast', async () => {
    // `status` is the one field a client branches on: an unrecognised value
    // means it cannot tell "you can open this" from "this never uploaded".
    const stub = stubFetch(() =>
      jsonResponse({ documents: [{ ...PENDING_DOCUMENT, status: 'uploading' }] }, 200),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.listDocuments(DOC_CASE_ID)));

    expect(error.message).toContain('status');
    expect(error.message).toContain('"pending" | "stored"');
  });

  test('an unfamiliar kind or content type is NOT rejected', async () => {
    // The deliberate asymmetry with `status`: the request types are unions so
    // a call site cannot invent one, but a server that grows its allowlist
    // must not break a deployed client's whole document list.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          documents: [
            { ...STORED_DOCUMENT, kind: 'mortgage_statement', contentType: 'image/webp' },
          ],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const documents = await client.listDocuments(DOC_CASE_ID);

    expect(documents[0]?.kind).toBe('mortgage_statement');
    expect(documents[0]?.contentType).toBe('image/webp');
  });

  test('a 404 on the case is a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'case not found' }, 404),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.listDocuments(DOC_CASE_ID)));

    expect(error.statusCode).toBe(404);
    expect(error).not.toBeInstanceOf(ApiValidationException);
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse({ documents: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(await rejection(client.listDocuments(DOC_CASE_ID)));

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('getDocumentUrl', () => {
  const DOWNLOAD = {
    url: 'https://documents.example.invalid/cases/x/y?X-Amz-Signature=not-a-real-signature',
    method: 'GET',
    expiresAt: '2026-07-28T11:07:03.456Z',
  };

  test('GETs /v1/cases/{caseId}/documents/{documentId}/url and maps the three fields', async () => {
    const stub = stubFetch(() => jsonResponse(DOWNLOAD, 200));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const download = await client.getDocumentUrl(DOC_CASE_ID, DOCUMENT_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(
      `https://staging-api.insolvia.ai/v1/cases/${DOC_CASE_ID}/documents/${DOCUMENT_ID}/url`,
    );
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(download).toEqual(DOWNLOAD);
  });

  test('URL-encodes both ids into the path', async () => {
    const stub = stubFetch(() => jsonResponse(DOWNLOAD, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.getDocumentUrl('case/one', 'doc two');

    expect(new URL(stub.lastRequest().url).pathname).toBe(
      '/v1/cases/case%2Fone/documents/doc%20two/url',
    );
  });

  test('a 404 for an unknown document is a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'document not found' }, 404),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.getDocumentUrl(DOC_CASE_ID, DOCUMENT_ID)));

    expect(error.statusCode).toBe(404);
    expect(error.message).toContain('document not found');
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(DOWNLOAD, 200));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.getDocumentUrl(DOC_CASE_ID, DOCUMENT_ID)),
    );

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('completeDocument', () => {
  test('POSTs .../complete with no body and maps the 200 {document}', async () => {
    const stub = stubFetch(() => jsonResponse({ document: STORED_DOCUMENT }, 200));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const confirmed = await client.completeDocument(DOC_CASE_ID, DOCUMENT_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(
      `https://staging-api.insolvia.ai/v1/cases/${DOC_CASE_ID}/documents/${DOCUMENT_ID}/complete`,
    );
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    // No request body, so no content type either.
    expect(seen.body).toBe('');
    expect(seen.headers.has('content-type')).toBe(false);

    expect(confirmed.status).toBe('stored');
    // The size is REPLACED by what S3 counted, not the 24 that was declared.
    expect(confirmed.byteSize).toBe(25);
  });

  test('a 409 means the bytes never arrived, and isUploadIncomplete says so', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ConflictError',
          message: 'the object for this document is not in the bucket; the upload did not complete',
        },
        409,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.completeDocument(DOC_CASE_ID, DOCUMENT_ID)),
    );

    expect(error.statusCode).toBe(409);
    expect(isUploadIncomplete(error)).toBe(true);
    // The action is "upload again", not "retry this call", so the message has
    // to survive to the caller.
    expect(error.message).toContain('the upload did not complete');
  });

  test('isUploadIncomplete is false for every other failure', async () => {
    expect(isUploadIncomplete(new ApiException({ statusCode: 404, body: '' }))).toBe(false);
    expect(isUploadIncomplete(new TypeError('Connection refused'))).toBe(false);
    expect(isUploadIncomplete(undefined)).toBe(false);
  });

  test('a 404 (deleted mid-flight) stays a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'document not found' }, 404),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.completeDocument(DOC_CASE_ID, DOCUMENT_ID)),
    );

    expect(error.statusCode).toBe(404);
    expect(isUploadIncomplete(error)).toBe(false);
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse({ document: STORED_DOCUMENT }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.completeDocument(DOC_CASE_ID, DOCUMENT_ID)),
    );

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('deleteDocument', () => {
  test('DELETEs the document and resolves on a 204 with no body', async () => {
    // The assertion that matters: a 204 carries no JSON, and the client must
    // not try to parse one. A decoder that assumed a body would turn every
    // successful delete into "response body was not valid JSON".
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.deleteDocument(DOC_CASE_ID, DOCUMENT_ID)).resolves.toBeUndefined();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('DELETE');
    expect(seen.url).toBe(
      `https://staging-api.insolvia.ai/v1/cases/${DOC_CASE_ID}/documents/${DOCUMENT_ID}`,
    );
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');
    expect(seen.headers.has('content-type')).toBe(false);
  });

  test('a 404 still maps to a plain ApiException with the body', async () => {
    // The no-body path must not lose the error path: a failure here has a JSON
    // envelope like every other.
    const body = JSON.stringify({ error: 'NotFoundError', message: 'document not found' });
    const stub = stubFetch(() => new Response(body, { status: 404 }));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.deleteDocument(DOC_CASE_ID, DOCUMENT_ID)));

    expect(error.statusCode).toBe(404);
    expect(error.body).toBe(body);
    expect(error.message).toContain('document not found');
  });

  test('a 401 on the delete is still ApiUnauthorizedException', async () => {
    const stub = stubFetch(() => jsonResponse({ error: 'Unauthorized' }, 401));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiUnauthorizedException(
      await rejection(client.deleteDocument(DOC_CASE_ID, DOCUMENT_ID)),
    );

    expect(error.source).toBe('server');
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.deleteDocument(DOC_CASE_ID, DOCUMENT_ID)),
    );

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('uploadDocument', () => {
  /**
   * The happy-path transport: the API's two calls plus the presigned PUT,
   * dispatched on what the client actually asked for — so a wrong URL or verb
   * fails as an unrecognised request rather than passing quietly.
   */
  function uploadStub(overrides: { readonly putStatus?: number } = {}) {
    return stubFetch((seen) => {
      if (seen.url.startsWith(UPLOAD_BLOCK.url)) {
        return new Response(overrides.putStatus === undefined ? '' : 'AccessDenied', {
          status: overrides.putStatus ?? 200,
        });
      }
      if (seen.url.endsWith('/complete')) {
        return jsonResponse({ document: STORED_DOCUMENT }, 200);
      }
      if (seen.url.endsWith('/documents') && seen.method === 'POST') {
        return jsonResponse({ document: PENDING_DOCUMENT, upload: UPLOAD_BLOCK }, 201);
      }
      return jsonResponse({ error: 'unexpected request', url: seen.url }, 418);
    });
  }

  const OPTIONS = {
    file: FILE,
    fileName: 'statement-june.pdf',
    kind: 'bank_statement',
    contentType: 'application/pdf',
  } as const;

  test('runs create → PUT → complete and returns the confirmed document', async () => {
    const stub = uploadStub();
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const document = await client.uploadDocument(DOC_CASE_ID, OPTIONS);

    const [create, put, complete] = stub.requests();
    expect(stub.callCount()).toBe(3);
    expect(create?.method).toBe('POST');
    expect(create?.url).toBe(`https://staging-api.insolvia.ai/v1/cases/${DOC_CASE_ID}/documents`);
    expect(put?.method).toBe('PUT');
    expect(put?.url).toBe(UPLOAD_BLOCK.url);
    expect(complete?.method).toBe('POST');
    expect(complete?.url).toBe(
      `https://staging-api.insolvia.ai/v1/cases/${DOC_CASE_ID}/documents/${DOCUMENT_ID}/complete`,
    );

    // The confirmed record, not the pending one it started from.
    expect(document).toEqual(STORED_DOCUMENT);
    expect(document.status).toBe('stored');
  });

  test('declares the size from the bytes, never from the caller', async () => {
    // byteSize is bound into the presigned signature: a declared size that
    // disagreed with the body would be a 403 with nothing in it to explain
    // why. There is deliberately no option to override this.
    const stub = uploadStub();
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.uploadDocument(DOC_CASE_ID, OPTIONS);

    const body = JSON.parse(stub.requests()[0]?.body ?? '') as Record<string, unknown>;
    expect(body).toEqual({
      kind: 'bank_statement',
      fileName: 'statement-june.pdf',
      contentType: 'application/pdf',
      byteSize: FILE.size,
    });
  });

  test('the PUT sends exactly the returned headers — no Authorization, nothing added', async () => {
    // THE ASSERTION THIS WHOLE METHOD EXISTS FOR. Those headers are signed, and
    // the URL is itself the credential: an Authorization header alongside it
    // makes S3 authenticate the request that way instead, and the signature
    // check fails.
    const stub = uploadStub();
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.uploadDocument(DOC_CASE_ID, OPTIONS);

    const put = stub.requests()[1];
    expect(put).toBeDefined();
    expect(headerMap(put?.headers ?? new Headers())).toEqual({
      'content-type': 'application/pdf',
      'x-amz-tagging': 'upload=unconfirmed',
    });
    expect(put?.headers.has('authorization')).toBe(false);
    expect(put?.headers.has('accept')).toBe(false);
    // The bytes themselves, not a re-encoding of them.
    expect(put?.rawBody).toBe(FILE);
  });

  test('a header the server starts signing rides along untouched', async () => {
    const extended = {
      ...UPLOAD_BLOCK,
      headers: { ...UPLOAD_BLOCK.headers, 'x-amz-checksum-crc32': 'AAAAAA==' },
    };
    const stub = stubFetch((seen) => {
      if (seen.url.startsWith(UPLOAD_BLOCK.url)) {
        return new Response('', { status: 200 });
      }
      if (seen.url.endsWith('/complete')) {
        return jsonResponse({ document: STORED_DOCUMENT }, 200);
      }
      return jsonResponse({ document: PENDING_DOCUMENT, upload: extended }, 201);
    });
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.uploadDocument(DOC_CASE_ID, OPTIONS);

    expect(stub.requests()[1]?.headers.get('x-amz-checksum-crc32')).toBe('AAAAAA==');
  });

  test('a failed PUT throws with S3’s status and body, and does NOT complete', async () => {
    // The pending record is deliberately left in place: the case still shows
    // the file as "upload didn't finish", the user can retry, and the bucket
    // reaps it within a day if they do not.
    const stub = uploadStub({ putStatus: 403 });
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.uploadDocument(DOC_CASE_ID, OPTIONS)));

    expect(error.statusCode).toBe(403);
    expect(error.body).toBe('AccessDenied');
    expect(error.message).toContain('presigned upload failed');
    // Two calls, not three: nothing claims an upload that did not land.
    expect(stub.callCount()).toBe(2);
  });

  test('a 409 from the confirm step surfaces as isUploadIncomplete', async () => {
    const stub = stubFetch((seen) => {
      if (seen.url.startsWith(UPLOAD_BLOCK.url)) {
        return new Response('', { status: 200 });
      }
      if (seen.url.endsWith('/complete')) {
        return jsonResponse(
          { error: 'ConflictError', message: 'the upload did not complete' },
          409,
        );
      }
      return jsonResponse({ document: PENDING_DOCUMENT, upload: UPLOAD_BLOCK }, 201);
    });
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await rejection(client.uploadDocument(DOC_CASE_ID, OPTIONS));

    expect(isUploadIncomplete(error)).toBe(true);
    expect(stub.callCount()).toBe(3);
  });

  test('a 400 on the create step never reaches the network for the PUT', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'ValidationError', fields: { fileName: 'Must be a file name.' } }, 400),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiValidationException(
      await rejection(client.uploadDocument(DOC_CASE_ID, { ...OPTIONS, fileName: '..' })),
    );

    expect(error.fields).toEqual({ fileName: 'Must be a file name.' });
    expect(stub.callCount()).toBe(1);
  });

  test('no access token throws ApiUnauthorizedException without calling fetch at all', async () => {
    const stub = uploadStub();
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.uploadDocument(DOC_CASE_ID, OPTIONS)),
    );

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

// The debtor endpoints are pinned against
// services/api/src/insolvia_api/api/routes/debtors.py and
// .../core/{debtors,provenance}.py. Two things about them differ from every
// other endpoint above and are deliberate on both sides:
//
//   1. THE BODIES ARE snake_case. `case_json` emits `createdAt`; `debtor_json`
//      emits `created_at` and `filing_role`. The models mirror the wire rather
//      than translating, so these literals are the server's spelling verbatim.
//   2. ABSENT MEANS ABSENT. The API omits empty values, empty sub-objects and
//      empty lists entirely instead of sending nulls, because most of a
//      progressive intake is empty most of the time. Several assertions below
//      are `'k' in obj`, not `toBeUndefined()`, for exactly that reason.
const DEBTOR_CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';

/**
 * A saved debtor as `debtor_json` builds it: identity, an always-present
 * `provenance` map, and only the case-data fields that hold something. The
 * timestamps carry microseconds because the API formats them with
 * `timespec="microseconds"`.
 */
const DEBTOR = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  case_id: DEBTOR_CASE_ID,
  filing_role: 'debtor_1',
  created_at: '2026-08-05T09:15:00.123456Z',
  updated_at: '2026-08-05T09:15:00.123456Z',
  provenance: {
    'name.given': { source: 'staff_typed' },
    'name.surname': { source: 'staff_typed' },
    'residence_address.city': { source: 'staff_typed' },
    'residence_address.state': { source: 'staff_typed' },
    'other_names_used[n1].surname': { source: 'staff_typed' },
    'credit_counseling.status': { source: 'staff_typed' },
  },
  name: { given: 'Ada', surname: 'Lovelace' },
  other_names_used: [{ id: 'n1', surname: 'Byron' }],
  residence_address: { city: 'Wilmington', state: 'DE' },
  credit_counseling: { status: 'completed_with_certificate' },
};

describe('putDebtor', () => {
  const REQUEST: PutDebtorRequest = {
    name: { given: 'Ada', surname: 'Lovelace' },
    other_names_used: [{ id: 'n1', surname: 'Byron' }],
    residence_address: { city: 'Wilmington', state: 'DE' },
    credit_counseling: { status: 'completed_with_certificate' },
    provenance: {
      'name.given': { source: 'staff_typed' },
      'name.surname': { source: 'staff_typed' },
      'residence_address.city': { source: 'staff_typed' },
      'residence_address.state': { source: 'staff_typed' },
      'other_names_used[n1].surname': { source: 'staff_typed' },
      'credit_counseling.status': { source: 'staff_typed' },
    },
  };

  test('PUTs /v1/cases/{caseId}/debtors/{filingRole} and maps the 201 a first save returns', async () => {
    const stub = stubFetch(() => jsonResponse(DEBTOR, 201));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(
      `https://staging-api.insolvia.ai/v1/cases/${DEBTOR_CASE_ID}/debtors/debtor_1`,
    );
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
    expect(JSON.parse(seen.body)).toEqual({
      name: { given: 'Ada', surname: 'Lovelace' },
      other_names_used: [{ id: 'n1', surname: 'Byron' }],
      residence_address: { city: 'Wilmington', state: 'DE' },
      credit_counseling: { status: 'completed_with_certificate' },
      provenance: REQUEST.provenance,
    });

    expect(saved).toEqual(DEBTOR);
  });

  test('accepts the 200 a repeat save returns, not only the 201', async () => {
    // The endpoint answers 201 when the role had no record and 200 when it
    // replaced one. Autosave sends the same request either way, so a client
    // that only accepted 201 would fail on every save after the first.
    const stub = stubFetch(() => jsonResponse(DEBTOR, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST)).resolves.toEqual(DEBTOR);
  });

  test('a 2xx that is neither 200 nor 201 is still a failure', async () => {
    // "Any 2xx" would accept a 204 from a proxy that never reached the
    // endpoint, and the failure would then surface as a malformed debtor
    // rather than as the unexpected status it is.
    // A 204 carries no body by definition — which is exactly why accepting it
    // as a success would surface as "the debtor was malformed".
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST)),
    );

    expect(error.statusCode).toBe(204);
  });

  test('omits absent members entirely — including sub-objects and lists that hold nothing', async () => {
    // The API prunes empties out of what it returns; the request mirrors that,
    // so a record sent and the record returned are the same shape. `in` rather
    // than toBeUndefined: a key present with an undefined value would still
    // serialise differently and still answer true here.
    const stub = stubFetch(() => jsonResponse(DEBTOR, 201));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_2', {
      name: { given: 'Ada', middle: undefined },
      other_names_used: [],
      employer_ids: [],
      residence_address: {},
      phone: undefined,
      provenance: { 'name.given': { source: 'staff_typed' } },
    });

    const body = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    expect(body).toEqual({
      name: { given: 'Ada' },
      provenance: { 'name.given': { source: 'staff_typed' } },
    });
    expect('middle' in (body.name as Record<string, unknown>)).toBe(false);
    expect('other_names_used' in body).toBe(false);
    expect('employer_ids' in body).toBe(false);
    expect('residence_address' in body).toBe(false);
    expect('phone' in body).toBe(false);
  });

  test('an empty provenance map is omitted, and an empty body is a legal save', async () => {
    // Progressive intake: a questionnaire the user has only opened must
    // persist, and it has nothing to attribute.
    const stub = stubFetch(() => jsonResponse({ ...DEBTOR, provenance: {} }, 201));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'non_filing_spouse', { provenance: {} });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({});
  });

  test('sends every body member under its exact snake_case wire name', async () => {
    const stub = stubFetch(() => jsonResponse(DEBTOR, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', {
      name: { given: 'Ada', middle: 'Augusta', surname: 'Lovelace', suffix: 'Jr.' },
      other_names_used: [{ id: 'n1', given: 'Ada', business_name: 'Analytical Engines' }],
      employer_ids: ['12-3456789'],
      residence_address: { line1: '1 Main St', line2: 'Apt 2', postal_code: '19801' },
      mailing_address: { city: 'Wilmington' },
      phone: '302-555-0100',
      mobile: '302-555-0101',
      email: 'ada@lovelace.law',
      venue: { basis: 'other', explanation: 'Moved 90 days ago.' },
      credit_counseling: { status: 'not_required', exemption_reason: 'active_duty' },
      signed_at: '2026-08-05',
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      name: { given: 'Ada', middle: 'Augusta', surname: 'Lovelace', suffix: 'Jr.' },
      other_names_used: [{ id: 'n1', given: 'Ada', business_name: 'Analytical Engines' }],
      employer_ids: ['12-3456789'],
      residence_address: { line1: '1 Main St', line2: 'Apt 2', postal_code: '19801' },
      mailing_address: { city: 'Wilmington' },
      phone: '302-555-0100',
      mobile: '302-555-0101',
      email: 'ada@lovelace.law',
      venue: { basis: 'other', explanation: 'Moved 90 days ago.' },
      credit_counseling: { status: 'not_required', exemption_reason: 'active_duty' },
      signed_at: '2026-08-05',
    });
  });

  test('sends a machine-sourced provenance entry whole, keeping an empty locator', async () => {
    // `provenance_json` server-side drops nulls and nothing else, so an
    // explicitly empty locator survives a round trip. Pruning it here would
    // make a re-sent record differ from the one received.
    const stub = stubFetch(() => jsonResponse(DEBTOR, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', {
      name: { given: 'Ada' },
      provenance: {
        'name.given': {
          source: 'ai_extracted',
          confirmed_by: 'staff-1',
          confirmed_at: '2026-08-05T12:00:00.000000Z',
          document_id: 'd1',
          extraction_id: 'x1',
          confidence: 0.9,
          locator: {},
        },
      },
    });

    const body = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    expect(body.provenance).toEqual({
      'name.given': {
        source: 'ai_extracted',
        confirmed_by: 'staff-1',
        confirmed_at: '2026-08-05T12:00:00.000000Z',
        document_id: 'd1',
        extraction_id: 'x1',
        confidence: 0.9,
        locator: {},
      },
    });
  });

  test('URL-encodes the caseId into the path', async () => {
    const stub = stubFetch(() => jsonResponse(DEBTOR, 201));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor('id with spaces/slash', 'debtor_1', REQUEST);

    expect(new URL(stub.lastRequest().url).pathname).toBe(
      '/v1/cases/id%20with%20spaces%2Fslash/debtors/debtor_1',
    );
  });

  test('a 400 carries the dotted per-field keys through unsplit', async () => {
    // The debtor endpoint keys its field errors by PATH, and provenance
    // failures are keyed by `provenance.<path>`. A client that split on "." to
    // group them would lose the one thing the form needs to find the input.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: {
            'name.given': 'Must be 200 characters or fewer.',
            'other_names_used[0].id': 'Must be letters, digits, hyphen or underscore.',
            'provenance.residence_address.city': 'This field has a value but no provenance.',
            tax_id: 'The stored tax id does not match — enter the full number to replace it.',
          },
        },
        400,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiValidationException(
      await rejection(client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST)),
    );

    expect(error.statusCode).toBe(400);
    expect(error.fields['name.given']).toBe('Must be 200 characters or fewer.');
    expect(error.fields['provenance.residence_address.city']).toBe(
      'This field has a value but no provenance.',
    );
    expect(error.fields['other_names_used[0].id']).toBe(
      'Must be letters, digits, hyphen or underscore.',
    );
    expect(Object.keys(error.fields)).toHaveLength(4);
  });

  test("maps a 404 to a plain ApiException — the case is unknown or not the caller's", async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'case not found' }, 404),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST)),
    );

    expect(error.statusCode).toBe(404);
    expect(error).not.toBeInstanceOf(ApiValidationException);
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(DEBTOR, 201));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST)),
    );

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });

  test('a 200 whose filing_role is not one of the three roles is rejected, not cast', async () => {
    const stub = stubFetch(() => jsonResponse({ ...DEBTOR, filing_role: 'debtor_3' }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST)),
    );

    expect(error.message).toContain('filing_role');
  });

  test('a malformed nested field is named by its dotted path, the way the API names it', async () => {
    const stub = stubFetch(() => jsonResponse({ ...DEBTOR, residence_address: { city: 7 } }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST)),
    );

    expect(error.message).toContain('residence_address.city');
  });

  test('the record sent and the record returned hold the same keys', async () => {
    // The property that makes fetch-edit-save work: the client prunes its
    // request exactly as `_prune` prunes the response, so a debtor can be read,
    // changed and written back without growing or losing keys. The stub echoes
    // the request the way the endpoint does.
    const stub = stubFetch((seen) =>
      jsonResponse(
        {
          id: DEBTOR.id,
          case_id: DEBTOR_CASE_ID,
          filing_role: 'debtor_1',
          created_at: DEBTOR.created_at,
          updated_at: DEBTOR.updated_at,
          ...(JSON.parse(seen.body) as Record<string, unknown>),
        },
        200,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST);

    const sent = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    const identity = ['id', 'case_id', 'filing_role', 'created_at', 'updated_at'];
    expect(
      Object.keys(saved)
        .filter((key) => !identity.includes(key))
        .sort(),
    ).toEqual(Object.keys(sent).sort());

    // And it survives a second pass: handing the decoded record straight back
    // sends the same bytes.
    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', saved);
    expect(JSON.parse(stub.lastRequest().body)).toEqual(sent);
  });

  // The tax id (issue 13.12 / #382). 987-65-4321 is from the SSA's
  // never-issued advertising block — the fixture value the API accepts on
  // purpose. This repo is public.

  test('sends a typed number as {kind, value}, verbatim', async () => {
    const stub = stubFetch(() => jsonResponse(DEBTOR_WITH_TAX_ID, 201));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', {
      tax_id: { kind: 'ssn', value: '987-65-4321' },
      provenance: { tax_id: { source: 'staff_typed' } },
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      tax_id: { kind: 'ssn', value: '987-65-4321' },
      provenance: { tax_id: { source: 'staff_typed' } },
    });
  });

  test('echoes the last four as {kind, last_four} to keep the stored number', async () => {
    // A questionnaire only ever holds the view after a save; sending it back
    // is what "this save did not touch the number" looks like on the wire.
    const stub = stubFetch(() => jsonResponse(DEBTOR_WITH_TAX_ID, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', {
      tax_id: { kind: 'ssn', last_four: '4321' },
      provenance: { tax_id: { source: 'staff_typed' } },
    });

    expect((JSON.parse(stub.lastRequest().body) as { tax_id: unknown }).tax_id).toEqual({
      kind: 'ssn',
      last_four: '4321',
    });
  });

  test('a typed number wins over the on-file echo, and a bare kind is omitted', async () => {
    const stub = stubFetch(() => jsonResponse(DEBTOR_WITH_TAX_ID, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', {
      tax_id: { kind: 'ssn', value: '987654322', last_four: '4321' },
      provenance: { tax_id: { source: 'staff_typed' } },
    });
    expect((JSON.parse(stub.lastRequest().body) as { tax_id: unknown }).tax_id).toEqual({
      kind: 'ssn',
      value: '987654322',
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', { tax_id: { kind: 'itin' } });
    expect('tax_id' in (JSON.parse(stub.lastRequest().body) as object)).toBe(false);
  });

  test('a decoded record with a tax id hands its view straight back', async () => {
    const stub = stubFetch(() => jsonResponse(DEBTOR_WITH_TAX_ID, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', REQUEST);
    expect(saved.tax_id).toEqual({ kind: 'ssn', last_four: '4321' });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', {
      ...saved,
      provenance: staffTypedProvenance(saved),
    });
    const sent = JSON.parse(stub.lastRequest().body) as {
      tax_id: unknown;
      provenance: Record<string, unknown>;
    };
    expect(sent.tax_id).toEqual({ kind: 'ssn', last_four: '4321' });
    expect(sent.provenance.tax_id).toEqual({ source: 'staff_typed' });
  });
});

/** {@link DEBTOR} with the last-four view the API adds once a number is stored. */
const DEBTOR_WITH_TAX_ID = {
  ...DEBTOR,
  provenance: { ...DEBTOR.provenance, tax_id: { source: 'staff_typed' } },
  tax_id: { kind: 'ssn', last_four: '4321' },
};

// A debtor copied from a firm client (ADR 0022), exactly as `debtor_json`
// writes one: `client_id` beside the identity, `differs_from_client` when the
// caller may see the directory, `client` provenance with its `client_id`, and
// the residence county the copy carries.
const CLIENT_DEBTOR = {
  id: 'd1c10000-4b2c-4d1e-9a7f-6c8e0d1f2a3b',
  case_id: 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b',
  filing_role: 'debtor_2',
  created_at: '2026-09-27T09:15:00.000000Z',
  updated_at: '2026-09-27T09:15:00.000000Z',
  client_id: CLIENT_ID_1,
  differs_from_client: ['phone'],
  provenance: {
    'name.given': { source: 'client', client_id: CLIENT_ID_1 },
    'residence_address.county': { source: 'client', client_id: CLIENT_ID_1 },
    phone: { source: 'staff_typed' },
  },
  name: { given: 'Sam' },
  residence_address: { state: 'FL', county: 'Hillsborough' },
  phone: '555-0199',
} as const;

describe('debtors linked to firm clients (ADR 0022)', () => {
  test('a copied debtor decodes its client link, its divergence and its client provenance', async () => {
    const stub = stubFetch(() => jsonResponse({ debtors: [CLIENT_DEBTOR] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const [debtor] = await client.listDebtors(CLIENT_DEBTOR.case_id);

    expect(debtor).toEqual(CLIENT_DEBTOR);
  });

  test('putDebtor keeps the county and never sends client_id — the server owns it', async () => {
    const stub = stubFetch(() => jsonResponse(CLIENT_DEBTOR, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(CLIENT_DEBTOR.case_id, 'debtor_2', {
      name: CLIENT_DEBTOR.name,
      residence_address: CLIENT_DEBTOR.residence_address,
      phone: CLIENT_DEBTOR.phone,
      provenance: CLIENT_DEBTOR.provenance,
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      name: { given: 'Sam' },
      residence_address: { state: 'FL', county: 'Hillsborough' },
      phone: '555-0199',
      provenance: CLIENT_DEBTOR.provenance,
    });
  });

  test('linkDebtorClient PUTs {client_id} to the role and maps a 201 copy', async () => {
    const stub = stubFetch(() => jsonResponse(CLIENT_DEBTOR, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const linked = await client.linkDebtorClient(CLIENT_DEBTOR.case_id, 'debtor_2', CLIENT_ID_1);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${CLIENT_DEBTOR.case_id}/debtors/debtor_2/client`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
    expect(JSON.parse(seen.body)).toEqual({ client_id: CLIENT_ID_1 });
    expect(linked.client_id).toBe(CLIENT_ID_1);
  });

  test('linkDebtorClient accepts a 200 re-link and surfaces a client_id refusal', async () => {
    const ok = stubFetch(() => jsonResponse(CLIENT_DEBTOR, 200));
    const okClient = new InsolviaApiClient(BASE_URL, {
      fetch: ok.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    expect(
      (await okClient.linkDebtorClient(CLIENT_DEBTOR.case_id, 'debtor_2', CLIENT_ID_1)).id,
    ).toBe(CLIENT_DEBTOR.id);

    const refused = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: { client_id: 'That client is already another debtor on this case.' },
        },
        400,
      ),
    );
    const refusedClient = new InsolviaApiClient(BASE_URL, {
      fetch: refused.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    const error = asApiValidationException(
      await rejection(
        refusedClient.linkDebtorClient(CLIENT_DEBTOR.case_id, 'debtor_2', CLIENT_ID_1),
      ),
    );
    expect(Object.keys(error.fields)).toEqual(['client_id']);
  });

  test.each([
    ['copyDebtorFromClient', 'copy-from-client'],
    ['copyDebtorToClient', 'copy-to-client'],
  ] as const)('%s POSTs no body to /%s and maps the debtor', async (method, act) => {
    const recopied = { ...CLIENT_DEBTOR, differs_from_client: [] };
    const stub = stubFetch(() => jsonResponse(recopied, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const debtor = await client[method](CLIENT_DEBTOR.case_id, 'debtor_2');

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${CLIENT_DEBTOR.case_id}/debtors/debtor_2/${act}`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');
    expect(debtor.differs_from_client).toEqual([]);
    expect(debtor.provenance['name.given']).toEqual({ source: 'client', client_id: CLIENT_ID_1 });
  });

  test('a re-copy refused on a filed case is a 409 ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ConflictError',
          message:
            'This case is filed — re-copying would change a filed petition. Amend it instead.',
        },
        409,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    const error = await rejection(client.copyDebtorFromClient(CLIENT_DEBTOR.case_id, 'debtor_1'));
    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).statusCode).toBe(409);
  });
});

describe('revisedProvenance', () => {
  const COPIED = { source: 'client', client_id: CLIENT_ID_1 } as const;
  const LOADED = {
    name: { given: 'Sam', surname: 'Example' },
    other_names_used: [{ id: 'alias-1', surname: 'Sample' }],
    phone: '555-0100',
    tax_id: { kind: 'ssn', last_four: '4321' },
    provenance: {
      'name.given': COPIED,
      'name.surname': COPIED,
      'other_names_used[alias-1].surname': COPIED,
      phone: COPIED,
      tax_id: { source: 'staff_typed' },
    },
  } as const;

  test('an untouched record keeps every entry it was loaded with', () => {
    const { provenance: _provenance, ...body } = LOADED;
    expect(revisedProvenance(body, LOADED)).toEqual(LOADED.provenance);
  });

  test('only the field the person changed becomes staff_typed', () => {
    const body = { ...LOADED, provenance: undefined, name: { ...LOADED.name, given: 'Samuel' } };
    expect(revisedProvenance(body, LOADED)).toEqual({
      ...LOADED.provenance,
      'name.given': { source: 'staff_typed' },
    });
  });

  test('a field the person added is staff_typed, and a cleared one has no entry', () => {
    const body = { name: LOADED.name, email: 'sam@example.test' };
    expect(revisedProvenance(body, LOADED)).toEqual({
      'name.given': COPIED,
      'name.surname': COPIED,
      email: { source: 'staff_typed' },
    });
  });

  test('an alias is matched by its id, not its position', () => {
    const body = {
      other_names_used: [
        { id: 'alias-2', surname: 'New' },
        { id: 'alias-1', surname: 'Sample' },
      ],
    };
    expect(revisedProvenance(body, LOADED)).toEqual({
      'other_names_used[alias-2].surname': { source: 'staff_typed' },
      'other_names_used[alias-1].surname': COPIED,
    });
  });

  test('a tax ID echoed as loaded keeps its entry; a number typed into it does not', () => {
    const echoed = revisedProvenance({ tax_id: { kind: 'ssn', last_four: '4321' } }, LOADED);
    const retyped = revisedProvenance(
      { tax_id: { kind: 'ssn', last_four: '4321', value: '987-65-4321' } },
      LOADED,
    );
    expect(echoed.tax_id).toBe(LOADED.provenance.tax_id);
    expect(retyped.tax_id).toEqual({ source: 'staff_typed' });
  });

  test('with nothing loaded it is staffTypedProvenance', () => {
    const body = { name: { given: 'Sam' }, phone: '555-0100' };
    expect(revisedProvenance(body, undefined)).toEqual(staffTypedProvenance(body));
  });
});

describe('listFirmClientCases', () => {
  const ENTRY = {
    filing_role: 'debtor_2',
    case: {
      id: 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b',
      createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      chapter: 13,
      district: 'Middle District of Florida',
      court: 'flmb',
      division: 'tampa',
      status: 'intake',
      createdAt: '2026-09-27T09:15:00.123456Z',
      updatedAt: '2026-09-27T09:15:00.123456Z',
    },
  };

  test('GETs /v1/firm/clients/{id}/cases and maps each role and case', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [ENTRY] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const entries = await client.listFirmClientCases(CLIENT_ID_1);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/clients/${CLIENT_ID_1}/cases`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(entries).toEqual([ENTRY]);
  });

  test('a prospect with no case is an empty list', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    expect(await client.listFirmClientCases(CLIENT_ID_1)).toEqual([]);
  });

  test('an entry without its case is refused rather than half-mapped', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [{ filing_role: 'debtor_1' }] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    await expect(client.listFirmClientCases(CLIENT_ID_1)).rejects.toThrow();
  });
});

describe('listDebtors', () => {
  const SECOND_DEBTOR = {
    id: 'b7f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3c',
    case_id: DEBTOR_CASE_ID,
    filing_role: 'debtor_2',
    created_at: '2026-08-05T09:16:00.000000Z',
    updated_at: '2026-08-05T09:16:00.000000Z',
    provenance: {},
  };

  test('GETs /v1/cases/{caseId}/debtors and unwraps the {"debtors": [...]} envelope', async () => {
    const stub = stubFetch(() => jsonResponse({ debtors: [DEBTOR, SECOND_DEBTOR] }, 200));
    const client = new InsolviaApiClient('https://staging-api.insolvia.ai', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const debtors = await client.listDebtors(DEBTOR_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`https://staging-api.insolvia.ai/v1/cases/${DEBTOR_CASE_ID}/debtors`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');
    expect(seen.headers.has('content-type')).toBe(false);

    expect(debtors).toEqual([DEBTOR, SECOND_DEBTOR]);
    // The order is the order the forms print debtors in, and the API owns it.
    expect(debtors.map((debtor) => debtor.filing_role)).toEqual(['debtor_1', 'debtor_2']);
  });

  test('a case with no debtors saved yet is an empty array, not a 404', async () => {
    const stub = stubFetch(() => jsonResponse({ debtors: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    expect(await client.listDebtors(DEBTOR_CASE_ID)).toEqual([]);
  });

  test('maps the tax id as its last-four view, and refuses a view without one', async () => {
    const stub = stubFetch(() => jsonResponse({ debtors: [DEBTOR_WITH_TAX_ID] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const [debtor] = await client.listDebtors(DEBTOR_CASE_ID);
    expect(debtor?.tax_id).toEqual({ kind: 'ssn', last_four: '4321' });

    // The API never sends a number; a decoder that tolerated a view missing
    // its last four would hand the screen a kind with nothing to show.
    const broken = stubFetch(() =>
      jsonResponse({ debtors: [{ ...DEBTOR_WITH_TAX_ID, tax_id: { kind: 'ssn' } }] }, 200),
    );
    const brokenClient = new InsolviaApiClient('http://localhost:8080', {
      fetch: broken.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    await expect(brokenClient.listDebtors(DEBTOR_CASE_ID)).rejects.toThrow();
  });

  test('an empty record comes back with an empty provenance map and no body keys at all', async () => {
    // `provenance` is the one member the API always sends; every case-data
    // member is genuinely absent rather than null when it holds nothing.
    const stub = stubFetch(() => jsonResponse({ debtors: [SECOND_DEBTOR] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const [debtor] = await client.listDebtors(DEBTOR_CASE_ID);

    expect(debtor?.provenance).toEqual({});
    expect(debtor !== undefined && 'name' in debtor).toBe(false);
    expect(debtor !== undefined && 'phone' in debtor).toBe(false);
    expect(debtor !== undefined && 'other_names_used' in debtor).toBe(false);
  });

  test('maps every field of a populated record, provenance included', async () => {
    const stub = stubFetch(() => jsonResponse({ debtors: [DEBTOR] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const [debtor] = await client.listDebtors(DEBTOR_CASE_ID);

    expect(debtor?.name).toEqual({ given: 'Ada', surname: 'Lovelace' });
    expect(debtor?.other_names_used).toEqual([{ id: 'n1', surname: 'Byron' }]);
    expect(debtor?.credit_counseling).toEqual({ status: 'completed_with_certificate' });
    expect(debtor?.provenance['other_names_used[n1].surname']).toEqual({ source: 'staff_typed' });
  });

  test('URL-encodes the caseId into the path', async () => {
    const stub = stubFetch(() => jsonResponse({ debtors: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.listDebtors('id with spaces/slash');

    expect(new URL(stub.lastRequest().url).pathname).toBe(
      '/v1/cases/id%20with%20spaces%2Fslash/debtors',
    );
  });

  test('a 200 without the "debtors" key throws ApiException naming it', async () => {
    const stub = stubFetch(() => jsonResponse({}, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    expect(asApiException(await rejection(client.listDebtors(DEBTOR_CASE_ID))).message).toContain(
      'debtors',
    );
  });

  test('a malformed element is rejected per-element and named by its index', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { debtors: [{ ...DEBTOR, provenance: { 'name.given': { source: 'vibes' } } }] },
        200,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.listDebtors(DEBTOR_CASE_ID)));

    expect(error.message).toContain('"debtors.0.provenance.name.given.source"');
  });

  test('maps a 404 to a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'case not found' }, 404),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.listDebtors(DEBTOR_CASE_ID)));

    expect(error.statusCode).toBe(404);
    expect(error).not.toBeInstanceOf(ApiValidationException);
  });

  test('no access token throws ApiUnauthorizedException without calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse({ debtors: [] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    const error = asApiUnauthorizedException(await rejection(client.listDebtors(DEBTOR_CASE_ID)));

    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('staffTypedProvenance', () => {
  // These cases are transcribed from services/api/tests/test_provenance.py —
  // TestPopulatedPaths and TestEvasionsFoundInReview — one for one. The walk
  // exists twice on purpose (the server is the authority and re-runs it on
  // every write; this copy saves the caller from guessing), and this block is
  // what stops the two from drifting apart silently: a change to
  // `populated_paths` that is not made here fails HERE first, rather than as an
  // unexplainable 400 in the app.
  const paths = (body: Record<string, unknown>): string[] =>
    Object.keys(staffTypedProvenance(body)).sort();

  test('absent values are not populated', () => {
    expect(paths({ a: null, b: '', c: [], d: {} })).toEqual([]);
  });

  test('an explicit undefined is absent too, the way a form hands one over', () => {
    // The TypeScript half's own case: a form field that was never touched is
    // `undefined` here where it would be `None` on the server.
    expect(paths({ a: undefined, name: { given: undefined } })).toEqual([]);
  });

  test('false and zero are answers, not absences', () => {
    // The classic bug this guards: `if (!value)` would treat "no, I do not rent
    // my residence" as an unanswered question, and an extraction that got it
    // wrong would then need no confirmation.
    expect(paths({ rents_residence: false, dependents: 0 })).toEqual([
      'dependents',
      'rents_residence',
    ]);
  });

  test('nested objects produce dotted paths', () => {
    expect(paths({ name: { given: 'Ada', surname: null } })).toEqual(['name.given']);
  });

  test('list elements are addressed by id, not by position', () => {
    expect(paths({ other_names_used: [{ id: 'n1', surname: 'Byron' }] })).toEqual([
      'other_names_used[n1].surname',
    ]);
  });

  test('reordering a list does not move a path', () => {
    // The whole reason embedded list elements carry an id.
    const first = {
      aliases: [
        { id: 'a', surname: 'X' },
        { id: 'b', surname: 'Y' },
      ],
    };
    const second = {
      aliases: [
        { id: 'b', surname: 'Y' },
        { id: 'a', surname: 'X' },
      ],
    };
    expect(paths(first)).toEqual(paths(second));
  });

  test('a list without element ids is attributed whole', () => {
    // Positional paths would be a lie, so the list gets one path instead of
    // element paths that reordering would silently reattach.
    expect(paths({ employer_ids: ['12-3456789'] })).toEqual(['employer_ids']);
  });

  test('a mixed list does not discard the paths before the bad element', () => {
    // Returning mid-loop threw away earlier elements' paths server-side, so one
    // entry for the list covered them all — and which behaviour you got
    // depended on the ORDER of the elements.
    const goodFirst = { aliases: [{ id: 'n1', surname: 'Byron' }, { surname: 'X' }] };
    const badFirst = { aliases: [{ surname: 'X' }, { id: 'n1', surname: 'Byron' }] };
    expect(paths(goodFirst)).toEqual(['aliases']);
    expect(paths(badFirst)).toEqual(['aliases']);
  });

  test('an id that cannot be addressed does not mint an illegal path', () => {
    // An id containing '.' or ']' used to produce a path the server's
    // provenance parser refused, and the caller was stuck.
    expect(paths({ aliases: [{ id: 'n.1', surname: 'Byron' }] })).toEqual(['aliases']);
  });

  test('an element id is never itself a path — it is the address', () => {
    expect(paths({ aliases: [{ id: 'n1' }] })).toEqual([]);
  });

  test('the tax id is ONE path, whichever shape it takes', () => {
    // Mirrors parse_debtor's one exception: the kind and the digits are one
    // identifier entered in one act, and the last-four echo is not a fact of
    // its own. Walking the object would mint `tax_id.kind` and
    // `tax_id.value`, which the API refuses as unattributed.
    expect(paths({ tax_id: { kind: 'ssn', value: '987-65-4321' } })).toEqual(['tax_id']);
    expect(paths({ tax_id: { kind: 'ssn', last_four: '4321' } })).toEqual(['tax_id']);
  });

  test('a kind with nothing typed is not populated — it is not sent either', () => {
    expect(paths({ tax_id: { kind: 'ssn' } })).toEqual([]);
    expect(paths({ tax_id: { kind: 'ssn', value: '' } })).toEqual([]);
  });

  test('a key that is not a field name fails loudly, before any request', () => {
    // These would otherwise produce a REQUIRED path that the server's
    // provenance parser then refuses as a key: no payload could satisfy both,
    // and the caller would be left with a 400 they could not fix.
    for (const key of ['SSN', 'legalName', '1099_income', 'case-number', '']) {
      expect(() => staffTypedProvenance({ [key]: 'value' })).toThrow(/not a field name/);
    }
  });

  test('stamps staff_typed on every path, and nothing else', () => {
    // `staff_typed` needs no confirmation — the person typing it IS the
    // confirmation. Anything machine-sourced needs a confirmer and a moment,
    // and inventing those is exactly what this helper must not do.
    expect(staffTypedProvenance({ name: { given: 'Ada' } })).toEqual({
      'name.given': { source: 'staff_typed' },
    });
  });

  test('skips server-stamped identity, so a fetched debtor can be handed straight back', async () => {
    // `debtor_body()` drops the same six keys before the server checks the
    // rule, so asking for provenance on them would be asking where an id came
    // from.
    const stub = stubFetch(() => jsonResponse({ debtors: [DEBTOR] }, 200));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const [debtor] = await client.listDebtors(DEBTOR_CASE_ID);

    expect(debtor).toBeDefined();
    expect(Object.keys(staffTypedProvenance(debtor as Debtor)).sort()).toEqual(
      Object.keys(DEBTOR.provenance).sort(),
    );
  });

  test('every key it produces is a path the API accepts, and covers every populated field', () => {
    // The property the two halves of the rule share, stated directly:
    // `_FIELD_PATH_RE` in core/provenance.py is transcribed here, so a path
    // this helper can mint but the server would refuse fails the test rather
    // than the request.
    const segment = '[a-z][a-z0-9_]*(?:\\[[A-Za-z0-9_-]+\\])?';
    const fieldPath = new RegExp(`^${segment}(?:\\.${segment})*$`);

    const body: PutDebtorRequest = {
      name: { given: 'Ada', surname: 'Lovelace' },
      other_names_used: [{ id: 'n1', surname: 'Byron' }],
      employer_ids: ['12-3456789'],
      residence_address: { city: 'Wilmington', state: 'DE' },
      venue: { basis: 'lived_longest_180_days' },
      credit_counseling: { status: 'not_required', exemption_reason: 'active_duty' },
      email: 'ada@lovelace.law',
    };

    const provenance = staffTypedProvenance(body);

    for (const path of Object.keys(provenance)) {
      expect(path).toMatch(fieldPath);
    }
    expect(Object.keys(provenance).sort()).toEqual([
      'credit_counseling.exemption_reason',
      'credit_counseling.status',
      'email',
      'employer_ids',
      'name.given',
      'name.surname',
      'other_names_used[n1].surname',
      'residence_address.city',
      'residence_address.state',
      'venue.basis',
    ]);
  });

  test('the map it builds satisfies the request it was built from', async () => {
    // End to end: whatever the codec ends up sending, every value in it has an
    // entry. That equality is invariant 1, checked before the request rather
    // than by a 400 after it.
    const body: PutDebtorRequest = {
      name: { given: 'Ada' },
      other_names_used: [{ id: 'n1', surname: 'Byron' }],
      residence_address: { city: 'Wilmington' },
    };
    const stub = stubFetch(() => jsonResponse(DEBTOR, 201));
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.putDebtor(DEBTOR_CASE_ID, 'debtor_1', {
      ...body,
      provenance: staffTypedProvenance(body),
    });

    const sent = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    const { provenance: _sentProvenance, ...sentBody } = sent;
    expect(Object.keys(staffTypedProvenance(sentBody)).sort()).toEqual(
      Object.keys(_sentProvenance as Record<string, unknown>).sort(),
    );
  });
});

describe('public endpoints stay public', () => {
  // The regression guard for the whole auth feature. `GET /health` and
  // `POST /v1/waitlist` are unauthenticated on the server, and the marketing
  // site calls the second one server-to-server with no user in sight.
  // Attaching a bearer token to either would leak a credential to an endpoint
  // that has no business seeing one, so configuring a provider must change
  // NOTHING about what these two send.
  test('health() sends no Authorization header even with a token provider configured', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { status: 'ok', service: 'insolvia-api', version: '0.1.0', environment: 'local' },
        200,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.health();

    const seen = stub.lastRequest();
    expect(seen.headers.has('authorization')).toBe(false);
    // The full header set, pinned: exactly what it sent before auth existed.
    expect(seen.headers.get('accept')).toBe('application/json');
  });

  test('joinWaitlist() sends no Authorization header even with a token provider configured', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ id: 'x', submittedAt: '2026-07-23T00:00:00.000Z' }, 201),
    );
    const client = new InsolviaApiClient('http://localhost:8080', {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.joinWaitlist({
      name: 'Ada Lovelace',
      firm: 'Lovelace Law LLC',
      email: 'ada@lovelace.law',
    });

    const seen = stub.lastRequest();
    expect(seen.headers.has('authorization')).toBe(false);
    expect(seen.headers.get('accept')).toBe('application/json');
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
  });

  test('a public call still works with no token provider at all', async () => {
    // The provider is optional: a client built for marketing or for a
    // signed-out app must not need one.
    const stub = stubFetch(() =>
      jsonResponse(
        { status: 'ok', service: 'insolvia-api', version: '0.1.0', environment: 'local' },
        200,
      ),
    );
    const client = new InsolviaApiClient('http://localhost:8080', { fetch: stub.fetch });

    await expect(client.health()).resolves.toMatchObject({ status: 'ok' });
    expect(stub.lastRequest().headers.has('authorization')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Firms: the tenancy surface.
//
// A case belongs to a FIRM, not to whoever opened it. These pin the wire shape
// of that model — the `firm` block on /v1/me, the two staff representations,
// and case assignment. Every response body below is copied from what the route
// handler actually returns, per this package's rule.
// ---------------------------------------------------------------------------

describe('the firm block on /v1/me', () => {
  const PERMISSIONS = {
    cases: 'add_edit',
    intake: 'add_edit',
    documents: 'add_edit',
    extraction_review: 'add_edit',
    creditor_library: 'hidden',
    notes: 'hidden',
    events: 'hidden',
    tasks: 'add_edit',
    clients: 'hidden',
    client_portal: 'hidden',
    electronic_filing: 'hidden',
    firm_administration: 'add_edit',
  };

  test('maps the firm block through, with the EFFECTIVE permissions', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          subject: SUBJECT,
          username: USERNAME,
          clientId: CLIENT_ID,
          scopes: ['aws.cognito.signin.user.admin'],
          expiresAt: 1893456000,
          firm: {
            id: 'f1a2b3c4-0000-4000-8000-000000000001',
            name: 'Example & Partners',
            role: 'attorney',
            firstName: 'Alice',
            lastName: 'Attorney',
            displayName: 'Alice Attorney',
            isAdmin: true,
            accessAllCases: false,
            defaultChapter: null,
            defaultCourt: null,
            defaultDivision: null,
            letterhead: null,
            signatureBlock: null,
            permissions: PERMISSIONS,
          },
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const me = await client.me();

    expect(me.firm).toEqual({
      id: 'f1a2b3c4-0000-4000-8000-000000000001',
      name: 'Example & Partners',
      role: 'attorney',
      firstName: 'Alice',
      lastName: 'Attorney',
      displayName: 'Alice Attorney',
      isAdmin: true,
      accessAllCases: false,
      permissions: PERMISSIONS,
      // The firm defaults and the caller's signature block (issue #360):
      // null until set — and null too when an older API omits them.
      defaultCourt: null,
      defaultDivision: null,
      defaultChapter: null,
      letterhead: null,
      signatureBlock: null,
    });
  });

  test('a caller in no firm has NO firm key — absent, not null', async () => {
    // The state a client renders as "ask your administrator to add you". A
    // `null` here would be indistinguishable from a decode that dropped it,
    // and `'firm' in me` is what a caller will actually write.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          subject: SUBJECT,
          username: USERNAME,
          clientId: CLIENT_ID,
          scopes: [],
          expiresAt: 1893456000,
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const me = await client.me();

    expect(me.firm).toBeUndefined();
    expect('firm' in me).toBe(false);
  });

  test('a feature the server did not send reads as hidden, never as permissive', async () => {
    // `extraction_review` ships later. A client that treated a missing key as
    // permissive would show a button the server refuses — fail closed, the
    // same rule the server applies to its own stored map.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          subject: SUBJECT,
          username: null,
          clientId: CLIENT_ID,
          scopes: [],
          expiresAt: null,
          firm: {
            id: 'f1a2b3c4-0000-4000-8000-000000000001',
            name: 'Example & Partners',
            role: 'staff',
            firstName: 'Sam',
            lastName: 'Staff',
            displayName: 'Sam Staff',
            isAdmin: false,
            accessAllCases: false,
            defaultChapter: null,
            defaultCourt: null,
            defaultDivision: null,
            letterhead: null,
            signatureBlock: null,
            permissions: { cases: 'view_only' },
          },
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const me = await client.me();

    expect(me.firm?.permissions.extraction_review).toBe('hidden');
    expect(me.firm?.permissions.cases).toBe('view_only');
  });

  test('a level this version cannot rank is malformed, not guessed', async () => {
    // The asymmetry with the case above, and it is the one that matters: an
    // unknown FEATURE is skipped (fail closed), an unknown LEVEL on a feature
    // we do know cannot be ranked at all, and guessing is the one direction
    // that can over-grant.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          subject: SUBJECT,
          username: null,
          clientId: CLIENT_ID,
          scopes: [],
          expiresAt: null,
          firm: {
            id: 'f1a2b3c4-0000-4000-8000-000000000001',
            name: 'Example & Partners',
            role: 'attorney',
            firstName: 'Alice',
            lastName: 'Attorney',
            displayName: 'Alice Attorney',
            isAdmin: false,
            accessAllCases: false,
            defaultChapter: null,
            defaultCourt: null,
            defaultDivision: null,
            letterhead: null,
            signatureBlock: null,
            permissions: { cases: 'full_control' },
          },
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.me()).rejects.toThrow(ApiException);
  });
});

describe('updateMe', () => {
  // Pinned against services/api/src/insolvia_api/api/routes/me.py's PATCH,
  // which answers with the SAME body as the GET — one serializer for both,
  // so the client re-renders from the response without a follow-up GET.
  const RENAMED = {
    subject: SUBJECT,
    username: USERNAME,
    clientId: CLIENT_ID,
    scopes: ['aws.cognito.signin.user.admin'],
    expiresAt: 1893456000,
    firm: {
      id: 'f1a2b3c4-0000-4000-8000-000000000001',
      name: 'Example & Partners',
      role: 'staff',
      firstName: 'Corrected',
      lastName: 'Name',
      displayName: 'Corrected Name',
      isAdmin: false,
      accessAllCases: false,
      defaultChapter: null,
      defaultCourt: null,
      defaultDivision: null,
      letterhead: null,
      signatureBlock: null,
      permissions: {
        cases: 'view_only',
        intake: 'view_only',
        documents: 'view_only',
        extraction_review: 'hidden',
        firm_administration: 'hidden',
      },
    },
  };

  test('PATCHes /v1/me with exactly the two name halves and maps the answered principal', async () => {
    const stub = stubFetch(() => jsonResponse(RENAMED, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const principal = await client.updateMe({ firstName: 'Corrected', lastName: 'Name' });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PATCH');
    expect(seen.url).toBe(`${BASE_URL}/v1/me`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('content-type')).toBe('application/json');
    // The whole writable surface. A `displayName` key here would mean the
    // client started sending a field the server derives and never accepts.
    expect(JSON.parse(seen.body)).toEqual({ firstName: 'Corrected', lastName: 'Name' });

    expect(principal.firm?.firstName).toBe('Corrected');
    expect(principal.firm?.lastName).toBe('Name');
    // The derived field rides along, which is what lets a screen that only
    // renders a name stay untouched by the split.
    expect(principal.firm?.displayName).toBe('Corrected Name');
    expect(principal.subject).toBe(SUBJECT);
  });

  test('sends only the half that was supplied', async () => {
    // OMIT-WHEN-ABSENT, this package's standing rule, and it carries meaning
    // here: an unsent half means "leave it alone", while `''` would mean
    // "erase it". Correcting a surname alone is the common case for a row
    // whose halves were derived from a pre-split display name.
    const stub = stubFetch(() => jsonResponse(RENAMED, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.updateMe({ lastName: 'Name' });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({ lastName: 'Name' });
  });

  test('a response missing a name half is a malformed contract, not an empty string', async () => {
    // `requireString` rather than an optional read. `''` is a value the server
    // always SENDS; a missing key is a contract break, and silently defaulting
    // it would hide exactly the drift this package exists to catch.
    const withoutHalves = {
      ...RENAMED,
      firm: Object.fromEntries(Object.entries(RENAMED.firm).filter(([key]) => key !== 'lastName')),
    };
    const stub = stubFetch(() => jsonResponse(withoutHalves, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.updateMe({ firstName: 'Corrected' })).rejects.toThrow(ApiException);
  });

  test('a 400 with a field message surfaces as ApiValidationException', async () => {
    // The literal body app_factory's FieldValidationError handler emits.
    const stub = stubFetch(() =>
      jsonResponse({ error: 'ValidationError', fields: { firstName: 'A name is required.' } }, 400),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const failure = client.updateMe({ firstName: ' ' });

    await expect(failure).rejects.toThrow(ApiValidationException);
    await failure.catch((caught: unknown) => {
      // Keyed by the HALF that was wrong, which is what puts the server's
      // message under the right input rather than under the whole form.
      expect((caught as ApiValidationException).fields.firstName).toBe('A name is required.');
    });
  });

  test('a caller in no firm gets the 403 through as an ApiException', async () => {
    // Unlike the GET, which reports firmlessness as an answer, there is no
    // row to rename — the server's ForbiddenError body comes through.
    const stub = stubFetch(() =>
      jsonResponse({ error: 'ForbiddenError', message: 'no active firm membership' }, 403),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.updateMe({ firstName: 'No', lastName: 'Body' })).rejects.toThrow(
      ApiException,
    );
  });

  test('refuses to send without a token, before any request', async () => {
    const stub = stubFetch(() => jsonResponse(RENAMED, 200));
    const client = new InsolviaApiClient(BASE_URL, { fetch: stub.fetch });

    await expect(client.updateMe({ firstName: 'No', lastName: 'Body' })).rejects.toThrow(
      ApiUnauthorizedException,
    );
    expect(stub.requests()).toHaveLength(0);
  });
});

describe('permits', () => {
  test('add_edit satisfies view_only, and hidden satisfies nothing', () => {
    // Exists so no caller writes `permissions.documents === 'add_edit'` and
    // thereby treats an add_edit holder as unable to view.
    expect(permits('add_edit', 'view_only')).toBe(true);
    expect(permits('add_edit', 'add_edit')).toBe(true);
    expect(permits('view_only', 'add_edit')).toBe(false);
    expect(permits('hidden', 'view_only')).toBe(false);
  });
});

describe('the firm record', () => {
  // Pinned against services/api/src/insolvia_api/api/routes/firm.py's
  // GET/PATCH /v1/firm — the literal firm_summary_json shape, which carries
  // NO createdBy/createdByEmail: those name the Insolvia staff member who
  // provisioned the firm and never appear in a tenant response.
  const FIRM_RECORD = {
    id: 'f1a2b3c4-0000-4000-8000-000000000001',
    name: 'Example & Partners',
    status: 'active',
    defaultCourt: null,
    defaultDivision: null,
    defaultChapter: null,
    letterhead: null,
    createdAt: '2026-01-05T09:00:00.000Z',
    updatedAt: '2026-08-01T12:00:00.000Z',
  };

  test('GETs /v1/firm and maps the tenant shape exactly', async () => {
    const stub = stubFetch(() => jsonResponse(FIRM_RECORD, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const firm = await client.getFirm();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(firm).toEqual({
      ...FIRM_RECORD,
      defaultCourt: null,
      defaultDivision: null,
      defaultChapter: null,
      letterhead: null,
    });
  });

  test('PATCHes /v1/firm with exactly a name and maps the echoed record', async () => {
    const stub = stubFetch(() => jsonResponse({ ...FIRM_RECORD, name: 'Example, LLP' }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const firm = await client.updateFirm({ name: 'Example, LLP' });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PATCH');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm`);
    expect(seen.headers.get('content-type')).toBe('application/json');
    // A rename alone sends the name alone. `status` here would be the client
    // offering a self-suspension the server's parser refuses to produce.
    expect(JSON.parse(seen.body)).toEqual({ name: 'Example, LLP' });
    expect(firm.name).toBe('Example, LLP');
  });

  // The firm defaults and letterhead (issue #360) — the literal
  // firm_defaults_json shape: explicit nulls until set, and `null` in a
  // PATCH is the clear instruction, sent as such.
  const LETTERHEAD = {
    name: 'Example & Partners, P.A.',
    address: { line1: '1 Main St', city: 'Tampa', state: 'FL', postal_code: '33602' },
    phone: '813-555-0100',
    email: 'office@example.test',
  };
  const WITH_DEFAULTS = {
    ...FIRM_RECORD,
    defaultCourt: 'flmb',
    defaultDivision: 'tampa',
    defaultChapter: 7,
    letterhead: LETTERHEAD,
  };

  test('GET /v1/firm maps the defaults as explicit nulls until set', async () => {
    const stub = stubFetch(() => jsonResponse(FIRM_RECORD, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const firm = await client.getFirm();

    expect(firm.defaultCourt).toBeNull();
    expect(firm.defaultDivision).toBeNull();
    expect(firm.defaultChapter).toBeNull();
    expect(firm.letterhead).toBeNull();
  });

  test('PATCH /v1/firm sends the defaults under their exact wire names and maps them back', async () => {
    const stub = stubFetch(() => jsonResponse(WITH_DEFAULTS, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const firm = await client.updateFirm({
      defaultCourt: 'flmb',
      defaultDivision: 'tampa',
      defaultChapter: 7,
      letterhead: LETTERHEAD,
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      defaultCourt: 'flmb',
      defaultDivision: 'tampa',
      defaultChapter: 7,
      letterhead: LETTERHEAD,
    });
    expect(firm.defaultCourt).toBe('flmb');
    expect(firm.defaultDivision).toBe('tampa');
    expect(firm.defaultChapter).toBe(7);
    expect(firm.letterhead).toEqual(LETTERHEAD);
  });

  test('PATCH /v1/firm sends null to CLEAR a default, and omits an unsupplied one', async () => {
    const stub = stubFetch(() => jsonResponse(FIRM_RECORD, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.updateFirm({ defaultCourt: null, defaultDivision: null });

    const body = JSON.parse(stub.lastRequest().body) as Record<string, unknown>;
    expect(body).toEqual({ defaultCourt: null, defaultDivision: null });
    expect('defaultChapter' in body).toBe(false);
    expect('name' in body).toBe(false);
  });

  test('a default chapter this version cannot rank is malformed, not guessed', async () => {
    const stub = stubFetch(() => jsonResponse({ ...FIRM_RECORD, defaultChapter: 9 }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getFirm()).rejects.toThrow(ApiException);
  });

  test('a status this version cannot rank is malformed, not guessed', async () => {
    const stub = stubFetch(() => jsonResponse({ ...FIRM_RECORD, status: 'archived' }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getFirm()).rejects.toThrow(ApiException);
  });

  test('a 400 with a field message surfaces as ApiValidationException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'ValidationError', fields: { name: 'A name is required.' } }, 400),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const failure = client.updateFirm({ name: ' ' });

    await expect(failure).rejects.toThrow(ApiValidationException);
    await failure.catch((caught: unknown) => {
      expect((caught as ApiValidationException).fields.name).toBe('A name is required.');
    });
  });
});

describe('signature blocks (issue #360)', () => {
  // The literal `signature_block_json` shape: a `filing_professional`-keyed
  // object, or null. It rides on the directory, the admin list, and the
  // /v1/me firm block; PATCH /v1/me and PATCH /v1/firm/users/{subject}
  // both write it, with null as the clear instruction.
  const BLOCK = {
    bar_number: '0123456',
    bar_state: 'FL',
    firm_name: 'Example & Partners',
    address: { line1: '1 Main St', city: 'Tampa', state: 'FL', postal_code: '33602' },
    phone: '813-555-0100',
    email: 'alice@example.test',
  };

  test('the directory carries each colleague’s block, null when unset', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          people: [
            {
              subject: 'a-1',
              firstName: 'Alice',
              lastName: 'Attorney',
              displayName: 'Alice Attorney',
              role: 'attorney',
              signatureBlock: BLOCK,
            },
            {
              subject: 'b-2',
              firstName: 'Bob',
              lastName: 'Paralegal',
              displayName: 'Bob Paralegal',
              role: 'paralegal',
              signatureBlock: null,
            },
          ],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const people = await client.listFirmDirectory();

    expect(people[0]?.signatureBlock).toEqual(BLOCK);
    expect(people[1]?.signatureBlock).toBeNull();
  });

  test('PATCH /v1/me sends the block under its wire name, and null to clear it', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          subject: SUBJECT,
          username: USERNAME,
          clientId: CLIENT_ID,
          scopes: [],
          expiresAt: 1893456000,
          firm: {
            id: 'f1a2b3c4-0000-4000-8000-000000000001',
            name: 'Example & Partners',
            role: 'attorney',
            firstName: 'Alice',
            lastName: 'Attorney',
            displayName: 'Alice Attorney',
            isAdmin: false,
            accessAllCases: false,
            permissions: { cases: 'add_edit' },
            defaultCourt: 'flmb',
            defaultDivision: 'tampa',
            defaultChapter: 7,
            letterhead: null,
            signatureBlock: BLOCK,
          },
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const me = await client.updateMe({ signatureBlock: BLOCK });
    expect(JSON.parse(stub.lastRequest().body)).toEqual({ signatureBlock: BLOCK });
    expect(me.firm?.signatureBlock).toEqual(BLOCK);
    // The firm defaults ride on the same block, for the create form.
    expect(me.firm?.defaultCourt).toBe('flmb');
    expect(me.firm?.defaultDivision).toBe('tampa');
    expect(me.firm?.defaultChapter).toBe(7);
    expect(me.firm?.letterhead).toBeNull();

    await client.updateMe({ signatureBlock: null });
    expect(JSON.parse(stub.lastRequest().body)).toEqual({ signatureBlock: null });
  });
});

describe('listCourts', () => {
  // Pinned against api/routes/courts.py's `courts_json`: the registry's
  // current release, districts with their divisions, counties by FIPS, and
  // the Case Upload status per court.
  const REGISTRY = {
    releaseId: 'courts/us-bankruptcy@2026-09-24',
    effectiveDate: '2026-09-24',
    districts: [
      {
        code: 'flmb',
        courtId: 'FLMBK',
        name: 'Middle District of Florida',
        state: 'FL',
        circuit: 11,
        website: 'https://www.flmb.uscourts.gov/',
        divisions: [
          {
            code: 'tampa',
            name: 'Tampa Division',
            officeCode: '8',
            officeCodeVerified: true,
            courthouse: {
              name: 'Sam M. Gibbons United States Courthouse',
              line1: '801 N. Florida Avenue',
              line2: 'Suite 555',
              city: 'Tampa',
              state: 'FL',
              postal_code: '33602',
            },
            counties: [{ name: 'Hillsborough', fips: '12057' }],
          },
          {
            code: 'fort-myers',
            name: 'Fort Myers Division',
            officeCode: null,
            officeCodeVerified: false,
            courthouse: null,
            counties: [{ name: 'Lee', fips: '12071' }],
          },
        ],
        caseUpload: { status: 'unverified', verifiedAt: null },
      },
    ],
  };

  test('GETs /v1/courts with a bearer token and maps the registry exactly', async () => {
    const stub = stubFetch(() => jsonResponse(REGISTRY, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const registry = await client.listCourts();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/courts`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(registry).toEqual(REGISTRY);
  });

  test('a caller in no firm is refused with a 403', async () => {
    const stub = stubFetch(() => jsonResponse({ error: 'Forbidden' }, 403));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.listCourts()).rejects.toThrow(ApiException);
  });
});

describe('listFirmDirectory', () => {
  test('GETs /v1/firm/directory and maps the thin colleague representation', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          people: [
            {
              subject: 'a-1',
              firstName: 'Alice',
              lastName: 'Attorney',
              displayName: 'Alice Attorney',
              signatureBlock: null,
              role: 'attorney',
            },
            {
              subject: 'b-2',
              firstName: 'Bob',
              lastName: 'Paralegal',
              displayName: 'Bob Paralegal',
              signatureBlock: null,
              role: 'paralegal',
            },
          ],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const people = await client.listFirmDirectory();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/directory`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(people).toEqual([
      {
        subject: 'a-1',
        firstName: 'Alice',
        lastName: 'Attorney',
        displayName: 'Alice Attorney',
        role: 'attorney',
        signatureBlock: null,
      },
      {
        subject: 'b-2',
        firstName: 'Bob',
        lastName: 'Paralegal',
        displayName: 'Bob Paralegal',
        role: 'paralegal',
        signatureBlock: null,
      },
    ]);
  });

  test('carries no email and no permissions — the thin representation', async () => {
    // If this ever starts returning more, it is a server change that widened
    // what every paralegal can see about their colleagues, and it should fail
    // here first.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          people: [
            {
              subject: 'a-1',
              firstName: 'Alice',
              lastName: 'Attorney',
              displayName: 'Alice Attorney',
              signatureBlock: null,
              role: 'attorney',
            },
          ],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const people = await client.listFirmDirectory();

    expect(people).toHaveLength(1);
    // `signatureBlock` is the one deliberate widening (issue #360): the
    // petition screen's "use firm default" is case work, and a bar number is
    // printed on every filing the attorney signs.
    expect(Object.keys(people[0]!).sort()).toEqual([
      'displayName',
      'firstName',
      'lastName',
      'role',
      'signatureBlock',
      'subject',
    ]);
  });
});

describe('the firm user endpoints', () => {
  const SUBJECT_ID = 'b0b00000-0000-4000-8000-00000000b0b0';
  const USER = {
    subject: SUBJECT_ID,
    email: 'bob@example.test',
    firstName: 'Bob',
    lastName: 'Paralegal',
    displayName: 'Bob Paralegal',
    role: 'paralegal',
    isAdmin: false,
    accessAllCases: false,
    signatureBlock: null,
    permissions: {
      cases: 'add_edit',
      intake: 'add_edit',
      documents: 'add_edit',
      extraction_review: 'add_edit',
      creditor_library: 'add_edit',
      notes: 'add_edit',
      events: 'hidden',
      tasks: 'hidden',
      clients: 'add_edit',
      client_portal: 'hidden',
      electronic_filing: 'hidden',
      firm_administration: 'hidden',
    },
    status: 'active',
    createdAt: '2026-07-23T09:15:00.123Z',
    updatedAt: '2026-07-23T09:15:00.123Z',
  };

  test('GETs /v1/firm/users and maps the whole record', async () => {
    const stub = stubFetch(() => jsonResponse({ users: [USER] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const users = await client.listFirmUsers();

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/users`);
    expect(users).toEqual([{ ...USER, signatureBlock: null }]);
  });

  test('POSTs only the fields that were supplied — no undefined keys', async () => {
    const stub = stubFetch(() => jsonResponse(USER, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.addFirmUser({
      email: 'bob@example.test',
      firstName: 'Bob',
      lastName: 'Paralegal',
      role: 'paralegal',
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/users`);
    // The server treats an absent key as "use the role default" and a present
    // one as an instruction, so sending `isAdmin: undefined` would be a
    // different request from omitting it.
    expect(JSON.parse(seen.body)).toEqual({
      email: 'bob@example.test',
      firstName: 'Bob',
      lastName: 'Paralegal',
      role: 'paralegal',
    });
  });

  test('sends the optional flags when they are given', async () => {
    const stub = stubFetch(() => jsonResponse(USER, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.addFirmUser({
      email: 'dana@example.test',
      firstName: 'Dana',
      lastName: 'Attorney',
      role: 'attorney',
      isAdmin: false,
      accessAllCases: true,
      permissions: { documents: 'view_only' },
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      email: 'dana@example.test',
      firstName: 'Dana',
      lastName: 'Attorney',
      role: 'attorney',
      isAdmin: false,
      accessAllCases: true,
      permissions: { documents: 'view_only' },
    });
  });

  test('an address that already has an account is a 409', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ConflictError',
          message: 'that email address already has an Insolvia account',
        },
        409,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await client
      .addFirmUser({
        email: 'taken@example.test',
        firstName: 'Al',
        lastName: 'Ready',
        role: 'staff',
      })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).statusCode).toBe(409);
  });

  test('PATCHes the subject into the path, encoded once, with only the sent fields', async () => {
    const stub = stubFetch(() => jsonResponse({ ...USER, isAdmin: true }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const updated = await client.updateFirmUser(SUBJECT_ID, { isAdmin: true });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PATCH');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/users/${SUBJECT_ID}`);
    expect(JSON.parse(seen.body)).toEqual({ isAdmin: true });
    expect(updated.isAdmin).toBe(true);
  });

  test('the last-administrator refusal is a 409, not a 403', async () => {
    // It is not a permission failure: the caller HAS the permission, and it is
    // the firm's state that does not admit the change. A client that reported
    // it as "you may not do this" would be telling the one person who may.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ConflictError',
          message: 'a firm must keep at least one active administrator',
        },
        409,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await client
      .updateFirmUser(SUBJECT_ID, { isAdmin: false })
      .catch((thrown: unknown) => thrown);

    expect((error as ApiException).statusCode).toBe(409);
  });

  test('DELETEs the subject and resolves on 204', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.removeFirmUser(SUBJECT_ID)).resolves.toBeUndefined();
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/users/${SUBJECT_ID}`);
  });
});

// ---------------------------------------------------------------------------
// The firm's reusable creditor library (issue 13.9 / #350). SNAKE_CASE on the
// wire, unlike every other firm-domain endpoint above — see
// insolvia_core.library_creditors' module docstring for why.
// ---------------------------------------------------------------------------

describe('the library creditor endpoints', () => {
  const CREDITOR_ID = 'c1a2b3c4-0000-4000-8000-000000000001';
  const CREDITOR_JSON = {
    id: CREDITOR_ID,
    name: 'Acme Collections',
    address: { line1: '1 Main St', city: 'Springfield', state: 'IL', postal_code: '62701' },
    additional_notice_parties: [
      { id: 'np1', name: 'Legal Dept', address: {}, account_last4: '1234' },
    ],
    preferred: true,
    notes: 'Reach the legal department directly.',
    created_at: '2026-07-23T09:15:00.123Z',
    updated_at: '2026-07-23T09:15:00.123Z',
  };
  const CREDITOR: LibraryCreditor = {
    id: CREDITOR_ID,
    name: 'Acme Collections',
    address: { line1: '1 Main St', city: 'Springfield', state: 'IL', postal_code: '62701' },
    additional_notice_parties: [
      { id: 'np1', name: 'Legal Dept', address: {}, account_last4: '1234' },
    ],
    preferred: true,
    notes: 'Reach the legal department directly.',
    created_at: '2026-07-23T09:15:00.123Z',
    updated_at: '2026-07-23T09:15:00.123Z',
  };

  test('GETs /v1/firm/creditors and maps the whole library', async () => {
    const stub = stubFetch(() => jsonResponse({ creditors: [CREDITOR_JSON] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const creditors = await client.listLibraryCreditors();

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/creditors`);
    expect(stub.lastRequest().method).toBe('GET');
    expect(creditors).toEqual([CREDITOR]);
  });

  test('POSTs a draft and maps the 201 back, snake_case throughout', async () => {
    const stub = stubFetch(() => jsonResponse(CREDITOR_JSON, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const created = await client.addLibraryCreditor({
      name: 'Acme Collections',
      address: { line1: '1 Main St', city: 'Springfield', state: 'IL', postal_code: '62701' },
      additional_notice_parties: [{ id: 'np1', name: 'Legal Dept', account_last4: '1234' }],
      preferred: true,
      notes: 'Reach the legal department directly.',
    });

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/creditors`);
    expect(stub.lastRequest().method).toBe('POST');
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      name: 'Acme Collections',
      address: { line1: '1 Main St', city: 'Springfield', state: 'IL', postal_code: '62701' },
      additional_notice_parties: [{ id: 'np1', name: 'Legal Dept', account_last4: '1234' }],
      preferred: true,
      notes: 'Reach the legal department directly.',
    });
    expect(created).toEqual(CREDITOR);
  });

  test('a draft with only a name omits every other key — no undefined leaks', async () => {
    const stub = stubFetch(() => jsonResponse(CREDITOR_JSON, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.addLibraryCreditor({ name: 'Acme Collections' });

    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({ name: 'Acme Collections' });
  });

  test('PUTs a whole replacement to /v1/firm/creditors/{id}', async () => {
    const stub = stubFetch(() => jsonResponse(CREDITOR_JSON, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const updated = await client.updateLibraryCreditor(CREDITOR_ID, {
      name: 'Acme Collections',
    });

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/creditors/${CREDITOR_ID}`);
    expect(stub.lastRequest().method).toBe('PUT');
    expect(updated).toEqual(CREDITOR);
  });

  test('DELETEs and resolves on 204', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.removeLibraryCreditor(CREDITOR_ID)).resolves.toBeUndefined();
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/creditors/${CREDITOR_ID}`);
  });

  test('a 400 on POST throws ApiValidationException with the server field messages', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'validation failed', fields: { name: 'A creditor name is required.' } },
        400,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await client.addLibraryCreditor({ name: '' }).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiValidationException);
    expect((error as ApiValidationException).fields.name).toBe('A creditor name is required.');
  });

  test('libraryProvenance tags every populated field with the library entry id', () => {
    const body = { name: 'Acme Collections', address: { line1: '1 Main St' } };
    expect(libraryProvenance(body, CREDITOR_ID)).toEqual({
      name: { source: 'library', library_creditor_id: CREDITOR_ID },
      'address.line1': { source: 'library', library_creditor_id: CREDITOR_ID },
    });
  });
});

// ---------------------------------------------------------------------------
// The caller's own CM/ECF credential (ADR 0024, guardrail 3). Fake values
// only: FAKE-ECF-USER, a fake password, a seed that is obviously not one.
// ---------------------------------------------------------------------------

describe('the filing credential endpoints', () => {
  const CREDENTIAL_ID = 'c0ffee00-0000-4000-8000-000000000001';
  const CREDENTIAL_JSON = {
    id: CREDENTIAL_ID,
    login: 'FAKE-ECF-USER',
    courts: ['txsb'],
    status: 'active',
    created_at: '2026-07-23T09:15:00.123Z',
    updated_at: '2026-07-23T09:15:00.123Z',
  };

  test('GETs /v1/me/filing-credentials and maps the status views', async () => {
    const stub = stubFetch(() => jsonResponse({ credentials: [CREDENTIAL_JSON] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const credentials = await client.listFilingCredentials();

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/filing-credentials`);
    expect(stub.lastRequest().method).toBe('GET');
    expect(credentials).toEqual([CREDENTIAL_JSON]);
  });

  test('POSTs the enrolment snake_case, omits absent courts, maps the 201', async () => {
    const stub = stubFetch(() => jsonResponse(CREDENTIAL_JSON, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const enrolled = await client.enrolFilingCredential({
      login: 'FAKE-ECF-USER',
      password: 'FAKE-ECF-PASSWORD',
      totp_seed: 'FAKEFAKEFAKEFAKE',
    });

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/filing-credentials`);
    expect(stub.lastRequest().method).toBe('POST');
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      login: 'FAKE-ECF-USER',
      password: 'FAKE-ECF-PASSWORD',
      totp_seed: 'FAKEFAKEFAKEFAKE',
    });
    expect(enrolled).toEqual(CREDENTIAL_JSON);
  });

  test('sends courts when given', async () => {
    const stub = stubFetch(() => jsonResponse(CREDENTIAL_JSON, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.enrolFilingCredential({
      login: 'FAKE-ECF-USER',
      password: 'FAKE-ECF-PASSWORD',
      totp_seed: 'FAKEFAKEFAKEFAKE',
      courts: ['txsb'],
    });

    expect(JSON.parse(stub.lastRequest().body as string).courts).toEqual(['txsb']);
  });

  test('a 400 surfaces the per-field messages', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'validation failed', fields: { totp_seed: 'Enter the authenticator key.' } },
        400,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await client
      .enrolFilingCredential({ login: 'FAKE-ECF-USER', password: 'x', totp_seed: 'x' })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiValidationException);
    expect((error as ApiValidationException).fields.totp_seed).toBe('Enter the authenticator key.');
  });

  test('DELETEs /v1/me/filing-credentials/{id} and resolves on 204', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.revokeFilingCredential(CREDENTIAL_ID)).resolves.toBeUndefined();
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/filing-credentials/${CREDENTIAL_ID}`);
  });

  test('a status other than active is refused as malformed', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ credentials: [{ ...CREDENTIAL_JSON, status: 'revoked' }] }, 200),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.listFilingCredentials()).rejects.toThrow(/status/);
  });
});

// ---------------------------------------------------------------------------
// The written filing authorization (ADR 0024, guardrail 2).
// ---------------------------------------------------------------------------

describe('the filing authorization endpoints', () => {
  const TEXT = {
    version: '2026-10-07-draft',
    digest: 'c526ac3fdfc34b9b2a03a42818b0e94eebad131472387fc516f0282b15fe3ce5',
    text: 'DRAFT, pending review.\n\nAuthorization to file under my CM/ECF login\n',
  };
  // authorization_json's exact shape, with the text beside it.
  const SIGNED_JSON = {
    text: TEXT,
    current_version: TEXT.version,
    current: true,
    signature: {
      id: 'a0700000-0000-4000-8000-000000000001',
      text_version: TEXT.version,
      text_digest: TEXT.digest,
      signed_at: '2100-01-01T00:01:00.000000Z',
    },
  };
  const UNSIGNED_JSON = {
    text: TEXT,
    current_version: TEXT.version,
    current: false,
    signature: null,
  };

  function client(stub: ReturnType<typeof stubFetch>) {
    return new InsolviaApiClient(BASE_URL, { fetch: stub.fetch, accessToken: () => ACCESS_TOKEN });
  }

  test('GETs /v1/me/filing-authorization and maps the unsigned view', async () => {
    const stub = stubFetch(() => jsonResponse(UNSIGNED_JSON, 200));

    const status = await client(stub).getFilingAuthorization();

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/filing-authorization`);
    expect(stub.lastRequest().method).toBe('GET');
    expect(status).toEqual(UNSIGNED_JSON);
  });

  test('POSTs the version and digest it was shown, snake_case, and maps the 201', async () => {
    const stub = stubFetch(() => jsonResponse(SIGNED_JSON, 201));

    const signed = await client(stub).signFilingAuthorization(TEXT);

    expect(stub.lastRequest().method).toBe('POST');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/filing-authorization`);
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      text_version: TEXT.version,
      text_digest: TEXT.digest,
    });
    expect(signed).toEqual(SIGNED_JSON);
  });

  test('a stale sign-in is an ApiReauthenticationRequiredException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ReauthenticationRequired', message: 'sign in again to continue' },
        403,
      ),
    );

    const error = await client(stub)
      .signFilingAuthorization(TEXT)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiReauthenticationRequiredException);
    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).statusCode).toBe(403);
  });

  test('any other 403 stays a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'ForbiddenError', message: 'feature not granted' }, 403),
    );

    const error = await client(stub)
      .getFilingAuthorization()
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiException);
    expect(error).not.toBeInstanceOf(ApiReauthenticationRequiredException);
  });

  test('DELETEs /v1/me/filing-authorization and resolves to how many were destroyed', async () => {
    const stub = stubFetch(() => jsonResponse({ credentials_revoked: 2 }, 200));

    await expect(client(stub).withdrawFilingAuthorization()).resolves.toBe(2);
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/filing-authorization`);
  });

  test('a signature without its digest is refused as malformed', async () => {
    const { text_digest: _dropped, ...partial } = SIGNED_JSON.signature;
    const stub = stubFetch(() => jsonResponse({ ...SIGNED_JSON, signature: partial }, 200));

    await expect(client(stub).getFilingAuthorization()).rejects.toThrow(/text_digest/);
  });
});

describe('the per-filing approval endpoints (ADR 0024, guardrail 1)', () => {
  const CASE = 'c0000000-0000-4000-8000-000000000001';
  const DIGEST = 'a'.repeat(64);
  // _view's exact shape (services/api api/routes/filing_approval.py):
  // camelCase, optional members absent, never null.
  const BASIS_JSON = {
    scheme: 'insolvia-filing-approval/1',
    digest: DIGEST,
    ready: true,
    blockers: [],
    court: { code: 'flmb', name: 'Middle District of Florida', divisionName: 'Tampa Division' },
    registryRelease: 'courts/us-bankruptcy@2026-09-24',
    packet: {
      id: 'p0000000-0000-4000-8000-000000000001',
      createdAt: '2099-01-15T12:00:00.000Z',
      sha256: 'b'.repeat(64),
      byteSize: 123456,
    },
    documents: [
      {
        position: 1,
        key: 'form/b101',
        title: 'B101 — Voluntary Petition',
        fileName: '01-b101.pdf',
        source: 'packet',
        handling: 'file',
        file: { byteSize: 4096, pageCount: 9, sha256: 'c'.repeat(64) },
      },
      {
        position: 2,
        key: 'creditor_matrix',
        title: 'Creditor matrix',
        fileName: 'creditor-matrix.txt',
        source: 'packet',
        handling: 'file',
        file: { byteSize: 19, sha256: 'd'.repeat(64) },
      },
      {
        position: 3,
        key: 'signature_instrument',
        title: 'Declaration for E-Filing',
        fileName: 'signature-instrument.pdf',
        source: 'outside',
        handling: 'own_event',
        note: 'Signed in wet ink.',
      },
    ],
    checklist: [{ id: 'court', status: 'ready', title: 'Court and division', detail: 'Tampa.' }],
    fee: {
      handling: 'hand_back_at_payment',
      verified: false,
      detail: 'Handed back at the payment step.',
      deadline: 'Paid at filing.',
    },
    signInMaxAgeSeconds: 300,
    approvalTtlSeconds: 3600,
  };
  const APPROVAL_JSON = {
    id: 'e0000000-0000-4000-8000-000000000001',
    filingId: 'f0000000-0000-4000-8000-000000000001',
    status: 'pending',
    digest: DIGEST,
    approvedBy: 'a0000000-0000-4000-8000-000000000001',
    approvedAt: '2099-01-15T12:00:00.000Z',
    expiresAt: '2099-01-15T13:00:00.000Z',
    credentialId: 'd0000000-0000-4000-8000-000000000001',
    court: 'flmb',
    division: 'tampa',
    packetId: 'p0000000-0000-4000-8000-000000000001',
  };

  function client(stub: ReturnType<typeof stubFetch>) {
    return new InsolviaApiClient(BASE_URL, { fetch: stub.fetch, accessToken: () => ACCESS_TOKEN });
  }

  test('GETs the basis, and no approval when there is none', async () => {
    const stub = stubFetch(() => jsonResponse({ basis: BASIS_JSON }, 200));

    const view = await client(stub).getFilingApproval(CASE);

    expect(stub.lastRequest().method).toBe('GET');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE}/filing-approval`);
    expect(view).toEqual({ basis: BASIS_JSON });
    expect(view.approval).toBeUndefined();
  });

  test('POSTs the digest it was shown and maps the 201', async () => {
    const stub = stubFetch(() => jsonResponse({ basis: BASIS_JSON, approval: APPROVAL_JSON }, 201));

    const view = await client(stub).approveFiling(CASE, { digest: DIGEST });

    expect(stub.lastRequest().method).toBe('POST');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE}/filing-approval`);
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({ digest: DIGEST });
    expect(view.approval).toEqual(APPROVAL_JSON);
  });

  test('names the login only when asked, snake_case', async () => {
    const stub = stubFetch(() => jsonResponse({ basis: BASIS_JSON, approval: APPROVAL_JSON }, 201));

    await client(stub).approveFiling(CASE, { digest: DIGEST, credentialId: 'cred-1' });

    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      digest: DIGEST,
      credential_id: 'cred-1',
    });
  });

  test('a stale sign-in is an ApiReauthenticationRequiredException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ReauthenticationRequired', message: 'sign in again to continue' },
        403,
      ),
    );

    const error = await client(stub)
      .approveFiling(CASE, { digest: DIGEST })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiReauthenticationRequiredException);
  });

  test('a filing set with a blocker is a 409 ApiException carrying the body', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'FilingSetNotReady', message: 'not ready: packet.', blockers: ['packet'] },
        409,
      ),
    );

    const error = await client(stub)
      .approveFiling(CASE, { digest: DIGEST })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).statusCode).toBe(409);
    expect((error as ApiException).body).toContain('FilingSetNotReady');
  });

  test('a voided approval decodes its reason', async () => {
    const voided = {
      ...APPROVAL_JSON,
      status: 'voided',
      voidedAt: '2099-01-15T12:05:00.000Z',
      voidReason: 'changed',
    };
    const stub = stubFetch(() => jsonResponse({ basis: BASIS_JSON, approval: voided }, 200));

    const view = await client(stub).getFilingApproval(CASE);

    expect(view.approval?.status).toBe('voided');
    expect(view.approval?.voidReason).toBe('changed');
  });

  test('DELETEs to cancel', async () => {
    const cancelled = { ...APPROVAL_JSON, status: 'voided', voidReason: 'cancelled' };
    const stub = stubFetch(() => jsonResponse({ basis: BASIS_JSON, approval: cancelled }, 200));

    const view = await client(stub).cancelFilingApproval(CASE);

    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE}/filing-approval`);
    expect(view.approval?.voidReason).toBe('cancelled');
  });

  test('an unknown status is refused as malformed', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ basis: BASIS_JSON, approval: { ...APPROVAL_JSON, status: 'filed' } }, 200),
    );

    await expect(client(stub).getFilingApproval(CASE)).rejects.toThrow(/status/);
  });

  // insolvia_core.filings.filing_json's exact shape (ADR 0024 PR 8).
  const FILING_JSON = {
    filingId: APPROVAL_JSON.filingId,
    approvalId: APPROVAL_JSON.id,
    attorneyId: APPROVAL_JSON.approvedBy,
    state: 'outcome_unknown',
    court: 'flmb',
    claimedAt: '2099-01-15T12:00:01.000Z',
    updatedAt: '2099-01-15T12:03:00.000Z',
    history: [
      { state: 'claimed', at: '2099-01-15T12:00:01.000Z' },
      { state: 'at_final_submit', at: '2099-01-15T12:02:00.000Z' },
      { state: 'outcome_unknown', at: '2099-01-15T12:03:00.000Z' },
    ],
    resolvable: true,
    driver: 'fake-cmecf/1',
    handBack: {
      reason: 'capture_interrupted',
      stage: 'submitted',
      title: 'The court confirmed the filing, but the receipt could not be stored',
      action: "Look the debtor up on the court's own case query.",
      link: 'packet',
    },
    unknownReason: 'capture_interrupted',
    confirmation: {
      caseNumber: '6:99-bk-10000',
      filedAt: '2099-01-15T12:02:30Z',
      docketEntries: ['1 Voluntary Petition'],
      receiptNumber: 'FAKE-1',
      feeDue: '$338.00',
    },
    followUps: ['pay_fee'],
  };
  const FILING_PATH = `${BASE_URL}/v1/cases/${CASE}/filings/${APPROVAL_JSON.filingId}/resolution`;

  test('the view decodes the filing record whole', async () => {
    const consumed = { ...APPROVAL_JSON, status: 'consumed' };
    const stub = stubFetch(() =>
      jsonResponse({ basis: BASIS_JSON, approval: consumed, filing: FILING_JSON }, 200),
    );

    const view = await client(stub).getFilingApproval(CASE);

    expect(view.filing).toEqual(FILING_JSON);
  });

  test('POSTs a filed resolution snake_case, always with the docket check', async () => {
    const resolution = {
      outcome: 'filed',
      resolvedBy: APPROVAL_JSON.approvedBy,
      resolvedAt: '2099-01-16T09:00:00.000Z',
      docketCheckedAt: '2099-01-16T09:00:00.000Z',
      caseNumber: '6:99-bk-10000',
      filedAt: '2099-01-15',
    };
    const stub = stubFetch(() =>
      jsonResponse(
        {
          basis: BASIS_JSON,
          approval: APPROVAL_JSON,
          filing: { ...FILING_JSON, resolvable: false, resolution },
        },
        200,
      ),
    );

    const view = await client(stub).resolveFiling(CASE, APPROVAL_JSON.filingId, {
      outcome: 'filed',
      case_number: '6:99-bk-10000',
      filed_at: '2099-01-15',
    });

    expect(stub.lastRequest().method).toBe('POST');
    expect(stub.lastRequest().url).toBe(FILING_PATH);
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      outcome: 'filed',
      docket_checked: true,
      case_number: '6:99-bk-10000',
      filed_at: '2099-01-15',
    });
    expect(view.filing?.resolution).toEqual(resolution);
  });

  test('a not-filed resolution sends no filing details', async () => {
    const stub = stubFetch(() => jsonResponse({ basis: BASIS_JSON }, 200));

    await client(stub).resolveFiling(CASE, APPROVAL_JSON.filingId, { outcome: 'not_filed' });

    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      outcome: 'not_filed',
      docket_checked: true,
    });
  });

  test('names the uploaded notice only when given', async () => {
    const stub = stubFetch(() => jsonResponse({ basis: BASIS_JSON }, 200));

    await client(stub).resolveFiling(CASE, APPROVAL_JSON.filingId, {
      outcome: 'filed',
      case_number: '6:99-bk-10000',
      filed_at: '2099-01-15',
      confirmation_document_id: 'doc-1',
    });

    expect(JSON.parse(stub.lastRequest().body as string)).toMatchObject({
      confirmation_document_id: 'doc-1',
    });
  });

  test('a refused resolution is a 409 carrying its reason', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ResolutionRefused', message: 'Record it as filed.', reason: 'court_confirmed' },
        409,
      ),
    );

    const error = await client(stub)
      .resolveFiling(CASE, APPROVAL_JSON.filingId, { outcome: 'not_filed' })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).statusCode).toBe(409);
    expect((error as ApiException).body).toContain('court_confirmed');
  });

  test('an unknown filing state is refused as malformed', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ basis: BASIS_JSON, filing: { ...FILING_JSON, state: 'lost' } }, 200),
    );

    await expect(client(stub).getFilingApproval(CASE)).rejects.toThrow(/state/);
  });
});

describe('the firm client endpoints (ADR 0022)', () => {
  const FIRM_CLIENT_ID = 'c11e0000-0000-4000-8000-000000000001';
  const CREATOR = 'a11c0000-0000-4000-8000-00000000a11c';
  // firm_client_json's exact shape — snake_case, absent fields omitted.
  const FIRM_CLIENT_JSON = {
    id: FIRM_CLIENT_ID,
    status: 'active',
    name: { given: 'Jordan', surname: 'Example' },
    other_names_used: [{ id: 'alias-1', surname: 'Sample' }],
    date_of_birth: '1980-02-29',
    residence_address: { line1: '1 Example St', city: 'Springfield', county: 'Sangamon' },
    email: 'jordan@example.test',
    lead_source: 'Referral',
    tax_id_last_four: '4320',
    created_at: '2026-09-26T09:15:00.123456Z',
    updated_at: '2026-09-26T09:15:00.123456Z',
    created_by: CREATOR,
  };
  const FIRM_CLIENT: FirmClient = {
    id: FIRM_CLIENT_ID,
    status: 'active',
    name: { given: 'Jordan', surname: 'Example' },
    other_names_used: [{ id: 'alias-1', surname: 'Sample' }],
    date_of_birth: '1980-02-29',
    residence_address: { line1: '1 Example St', city: 'Springfield', county: 'Sangamon' },
    email: 'jordan@example.test',
    lead_source: 'Referral',
    tax_id_last_four: '4320',
    created_at: '2026-09-26T09:15:00.123456Z',
    updated_at: '2026-09-26T09:15:00.123456Z',
    created_by: CREATOR,
  };

  function clientWith(stub: ReturnType<typeof stubFetch>): InsolviaApiClient {
    return new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
  }

  test('GETs /v1/firm/clients and maps the whole directory', async () => {
    const stub = stubFetch(() => jsonResponse({ clients: [FIRM_CLIENT_JSON] }, 200));

    const clients = await clientWith(stub).listFirmClients();

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/clients`);
    expect(stub.lastRequest().method).toBe('GET');
    expect(clients).toEqual([FIRM_CLIENT]);
  });

  test('POSTs a snake_case draft, county included, and maps the 201 back', async () => {
    const stub = stubFetch(() => jsonResponse(FIRM_CLIENT_JSON, 201));

    const created = await clientWith(stub).createFirmClient({
      name: { given: 'Jordan', surname: 'Example' },
      other_names_used: [{ id: 'alias-1', surname: 'Sample' }],
      date_of_birth: '1980-02-29',
      residence_address: { line1: '1 Example St', city: 'Springfield', county: 'Sangamon' },
      email: 'jordan@example.test',
      lead_source: 'Referral',
    });

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/clients`);
    expect(stub.lastRequest().method).toBe('POST');
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      name: { given: 'Jordan', surname: 'Example' },
      other_names_used: [{ id: 'alias-1', surname: 'Sample' }],
      date_of_birth: '1980-02-29',
      residence_address: { line1: '1 Example St', city: 'Springfield', county: 'Sangamon' },
      email: 'jordan@example.test',
      lead_source: 'Referral',
    });
    expect(created).toEqual(FIRM_CLIENT);
  });

  test('a name-only draft omits every other key — no undefined leaks', async () => {
    const stub = stubFetch(() => jsonResponse(FIRM_CLIENT_JSON, 201));

    await clientWith(stub).createFirmClient({ name: { surname: 'Example' } });

    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      name: { surname: 'Example' },
    });
  });

  test('GETs one client by id, encoded once', async () => {
    const stub = stubFetch(() => jsonResponse(FIRM_CLIENT_JSON, 200));

    const fetched = await clientWith(stub).getFirmClient('id/with slash');

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/clients/id%2Fwith%20slash`);
    expect(fetched).toEqual(FIRM_CLIENT);
  });

  test('PUTs a whole replacement to /v1/firm/clients/{id}', async () => {
    const stub = stubFetch(() => jsonResponse(FIRM_CLIENT_JSON, 200));

    const updated = await clientWith(stub).updateFirmClient(FIRM_CLIENT_ID, {
      name: { surname: 'Example' },
    });

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/clients/${FIRM_CLIENT_ID}`);
    expect(stub.lastRequest().method).toBe('PUT');
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      name: { surname: 'Example' },
    });
    expect(updated).toEqual(FIRM_CLIENT);
  });

  test('archives with a PUT to /status carrying only the status', async () => {
    const stub = stubFetch(() => jsonResponse({ ...FIRM_CLIENT_JSON, status: 'archived' }, 200));

    const archived = await clientWith(stub).setFirmClientStatus(FIRM_CLIENT_ID, 'archived');

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/clients/${FIRM_CLIENT_ID}/status`);
    expect(stub.lastRequest().method).toBe('PUT');
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({ status: 'archived' });
    expect(archived.status).toBe('archived');
  });

  test('a minimal record decodes with every optional field absent', async () => {
    const minimal = {
      id: FIRM_CLIENT_ID,
      status: 'active',
      name: { given: 'Mononym' },
      created_at: '2026-09-26T09:15:00.123456Z',
      updated_at: '2026-09-26T09:15:00.123456Z',
      created_by: CREATOR,
    };
    const stub = stubFetch(() => jsonResponse(minimal, 200));

    const fetched = await clientWith(stub).getFirmClient(FIRM_CLIENT_ID);

    expect(fetched).toEqual(minimal);
  });

  test('an unknown status or a missing name is a contract break', async () => {
    const badStatus = stubFetch(() => jsonResponse({ ...FIRM_CLIENT_JSON, status: 'merged' }, 200));
    await expect(clientWith(badStatus).getFirmClient(FIRM_CLIENT_ID)).rejects.toThrow('status');

    const { name: _dropped, ...nameless } = FIRM_CLIENT_JSON;
    const noName = stubFetch(() => jsonResponse(nameless, 200));
    await expect(clientWith(noName).getFirmClient(FIRM_CLIENT_ID)).rejects.toThrow('name');
  });

  test('a 400 on POST throws ApiValidationException with the server field messages', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ValidationError', fields: { name: 'A surname or a given name is required.' } },
        400,
      ),
    );

    const error = await clientWith(stub)
      .createFirmClient({ name: {} })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiValidationException);
    expect((error as ApiValidationException).fields.name).toBe(
      'A surname or a given name is required.',
    );
  });

  const MERGED_ID = 'c11e0000-0000-4000-8000-000000000002';
  const MERGED_JSON = {
    ...FIRM_CLIENT_JSON,
    id: MERGED_ID,
    status: 'archived',
    merged_into: FIRM_CLIENT_ID,
  };

  test('merges with a POST to the survivor carrying only merged_client_id', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ client: FIRM_CLIENT_JSON, merged: MERGED_JSON }, 200),
    );

    const result = await clientWith(stub).mergeFirmClient(FIRM_CLIENT_ID, MERGED_ID);

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/clients/${FIRM_CLIENT_ID}/merge`);
    expect(stub.lastRequest().method).toBe('POST');
    expect(JSON.parse(stub.lastRequest().body as string)).toEqual({
      merged_client_id: MERGED_ID,
    });
    expect(result.client).toEqual(FIRM_CLIENT);
    expect(result.merged.status).toBe('archived');
    expect(result.merged.merged_into).toBe(FIRM_CLIENT_ID);
  });

  test('a merged client read on its own carries merged_into', async () => {
    const stub = stubFetch(() => jsonResponse(MERGED_JSON, 200));

    const fetched = await clientWith(stub).getFirmClient(MERGED_ID);

    expect(fetched.merged_into).toBe(FIRM_CLIENT_ID);
  });

  test('a merge answer missing either client is a contract break', async () => {
    const stub = stubFetch(() => jsonResponse({ client: FIRM_CLIENT_JSON }, 200));
    await expect(clientWith(stub).mergeFirmClient(FIRM_CLIENT_ID, MERGED_ID)).rejects.toThrow(
      'merged',
    );
  });

  test('a refused merge is a 409 ApiException with the server message', async () => {
    const message =
      "These two clients are both debtors on the same case. Link that case's " +
      'debtor to the right client first, then merge.';
    const stub = stubFetch(() => jsonResponse({ error: 'ConflictError', message }, 409));

    const error = await rejection(clientWith(stub).mergeFirmClient(FIRM_CLIENT_ID, MERGED_ID));

    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).statusCode).toBe(409);
    expect((error as ApiException).message).toContain(message);
  });

  test('an unknown merged client is a 400 keyed merged_client_id', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        { error: 'ValidationError', fields: { merged_client_id: 'No such client.' } },
        400,
      ),
    );

    const error = await rejection(clientWith(stub).mergeFirmClient(FIRM_CLIENT_ID, 'nope'));

    expect(error).toBeInstanceOf(ApiValidationException);
    expect((error as ApiValidationException).fields.merged_client_id).toBe('No such client.');
  });
});

// The case lifecycle (issue 14.3 / #355), pinned against
// services/api/src/insolvia_api/api/routes/{cases,case_lifecycle}.py and
// packages/insolvia_core/src/insolvia_core/cases.py.
describe('the case lifecycle (issue #355)', () => {
  const CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const COPY_ID = 'c0b10000-0000-4000-8000-0000000c0b10';
  const FIRM_CLIENT_ID_LIFECYCLE = 'c1100000-0000-4000-8000-0000000c11b0';
  const FILED_CASE = {
    id: CASE_ID,
    createdBy: SUBJECT,
    chapter: 7,
    district: 'Middle District of Florida',
    court: 'flmb',
    division: 'tampa',
    status: 'filed',
    createdAt: '2026-07-23T09:15:00.123456Z',
    updatedAt: '2026-09-01T10:00:00.000000Z',
    filedAt: '2026-09-01',
    caseNumber: '8:26-bk-01234',
    judge: 'Hon. Example Judge',
    trustee: 'Example Trustee',
    officeFileNumber: 'F-1001',
    archivedAt: '2026-09-30T10:00:00.000000Z',
    archivedBy: SUBJECT,
  };

  function lifecycleClient(stub: { fetch: FetchLike }): InsolviaApiClient {
    return new InsolviaApiClient(BASE_URL, { fetch: stub.fetch, accessToken: () => ACCESS_TOKEN });
  }

  test('the statuses, the moves and "filed" mirror insolvia_core.cases', () => {
    expect(CASE_STATUSES).toEqual([
      'intake',
      'ready_to_file',
      'filed',
      'discharged',
      'dismissed',
      'closed',
    ]);
    expect(PROSPECT_STAGES).toEqual([
      'possible',
      'consultation_scheduled',
      'awaiting_signed_agreement',
      'exhausted',
    ]);
    expect(CASE_TRANSITIONS.filed).toEqual(['discharged', 'dismissed', 'closed']);
    expect(CASE_TRANSITIONS.closed).toEqual(['filed']);
    expect(CASE_STATUSES.filter(isFiledStatus)).toEqual([
      'filed',
      'discharged',
      'dismissed',
      'closed',
    ]);
  });

  test('a case maps its docket facts and archive stamp, each absent until set', async () => {
    const stub = stubFetch(() => jsonResponse(FILED_CASE, 200));

    const matter = await lifecycleClient(stub).getCase(CASE_ID);

    expect(matter).toEqual(FILED_CASE);
  });

  test('a prospect is not a case status: the client decodes it as malformed', async () => {
    await expect(
      lifecycleClient(
        stubFetch(() => jsonResponse({ ...FILED_CASE, status: 'prospect' }, 200)),
      ).getCase(CASE_ID),
    ).rejects.toThrow();
    await expect(
      lifecycleClient(
        stubFetch(() => jsonResponse({ ...FILED_CASE, status: 'shredded' }, 200)),
      ).getCase(CASE_ID),
    ).rejects.toThrow();
  });

  test('a prospect CLIENT is staged with a PUT, and the stage maps back', async () => {
    const staged = {
      id: FIRM_CLIENT_ID_LIFECYCLE,
      status: 'active',
      name: { surname: 'Example' },
      prospect_stage: 'consultation_scheduled',
      created_at: '2026-09-30T10:00:00.000000Z',
      updated_at: '2026-10-01T10:00:00.000000Z',
      created_by: SUBJECT,
    };
    const stub = stubFetch(() => jsonResponse(staged, 200));

    const client = await lifecycleClient(stub).setFirmClientProspectStage(
      FIRM_CLIENT_ID_LIFECYCLE,
      'consultation_scheduled',
    );

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/clients/${FIRM_CLIENT_ID_LIFECYCLE}/prospect-stage`);
    expect(JSON.parse(seen.body)).toEqual({ prospect_stage: 'consultation_scheduled' });
    expect(client.prospect_stage).toBe('consultation_scheduled');
  });

  test('null takes a prospect out of the funnel, sent as null', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          id: FIRM_CLIENT_ID_LIFECYCLE,
          status: 'active',
          name: { surname: 'Example' },
          created_at: '2026-09-30T10:00:00.000000Z',
          updated_at: '2026-10-01T10:00:00.000000Z',
          created_by: SUBJECT,
        },
        200,
      ),
    );

    const client = await lifecycleClient(stub).setFirmClientProspectStage(
      FIRM_CLIENT_ID_LIFECYCLE,
      null,
    );

    expect(JSON.parse(stub.lastRequest().body)).toEqual({ prospect_stage: null });
    expect('prospect_stage' in client).toBe(false);
  });

  test('a retained client refuses a stage with a 409', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'ConflictError', message: 'This client has been retained.' }, 409),
    );
    const error = asApiException(
      await rejection(
        lifecycleClient(stub).setFirmClientProspectStage(FIRM_CLIENT_ID_LIFECYCLE, 'possible'),
      ),
    );
    expect(error.statusCode).toBe(409);
  });

  test('updateCase sends the docket facts snake_case, with null to clear', async () => {
    const stub = stubFetch(() => jsonResponse(FILED_CASE, 200));

    await lifecycleClient(stub).updateCase(CASE_ID, {
      status: 'filed',
      filed_at: '2026-09-01',
      case_number: '8:26-bk-01234',
      judge: 'Hon. Example Judge',
      trustee: null,
      office_file_number: 'F-1001',
      chapter: undefined,
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      status: 'filed',
      filed_at: '2026-09-01',
      case_number: '8:26-bk-01234',
      judge: 'Hon. Example Judge',
      trustee: null,
      office_file_number: 'F-1001',
    });
  });

  test('listCases asks for the archive with archived=true, and never sends false', async () => {
    const stub = stubFetch(() => jsonResponse({ cases: [FILED_CASE] }, 200));
    const client = lifecycleClient(stub);

    await client.listCases({ archived: true, limit: 10 });
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases?limit=10&archived=true`);
    await client.listCases({ archived: false });
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases`);
  });

  test('GETs the lifecycle oldest first, optional fields only where present', async () => {
    const events = [
      {
        kind: 'status',
        effectiveOn: '2026-08-01',
        recordedAt: '2026-08-01T10:00:00.000000Z',
        recordedBy: SUBJECT,
        provenance: 'manual',
        fromStatus: 'intake',
        toStatus: 'ready_to_file',
        chapter: 7,
      },
      {
        // The filing worker's `filed` (ADR 0024 PR 8): no person, a filing
        // id, the petition date and the petition chapter (ADR 0027).
        kind: 'status',
        effectiveOn: '2026-08-28',
        recordedAt: '2026-09-01T10:00:00.000000Z',
        recordedBy: 'filing-worker',
        provenance: 'filing-worker',
        fromStatus: 'ready_to_file',
        toStatus: 'filed',
        chapter: 7,
        filingId: 'f0000000-0000-4000-8000-000000000001',
      },
    ];
    const stub = stubFetch(() => jsonResponse({ events }, 200));

    const decoded = await lifecycleClient(stub).listCaseLifecycle(CASE_ID);

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/lifecycle`);
    expect(decoded).toEqual(events);
  });

  test('refuses a lifecycle event of a kind the API never sends', async () => {
    const event = {
      kind: 'reopened',
      effectiveOn: '2026-08-01',
      recordedAt: '2026-08-01T10:00:00.000000Z',
      recordedBy: SUBJECT,
      provenance: 'manual',
    };
    const stub = stubFetch(() => jsonResponse({ events: [event] }, 200));

    await expect(lifecycleClient(stub).listCaseLifecycle(CASE_ID)).rejects.toThrow();
  });

  test('PUTs {archived} to archive or restore, and maps the Case', async () => {
    const stub = stubFetch(() => jsonResponse(FILED_CASE, 200));

    const archived = await lifecycleClient(stub).setCaseArchived(CASE_ID, true);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/archived`);
    expect(JSON.parse(seen.body)).toEqual({ archived: true });
    expect(archived.archivedBy).toBe(SUBJECT);
  });

  test('DELETEs a case for a 204, and a filed case is a 409', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    await expect(lifecycleClient(stub).deleteCase(CASE_ID)).resolves.toBeUndefined();
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}`);

    const refused = stubFetch(() =>
      jsonResponse({ error: 'ConflictError', message: 'A filed case cannot be deleted.' }, 409),
    );
    const error = asApiException(await rejection(lifecycleClient(refused).deleteCase(CASE_ID)));
    expect(error.statusCode).toBe(409);
  });

  test('POSTs a copy with no body and maps the new Case from the 201', async () => {
    const copy = {
      id: COPY_ID,
      createdBy: SUBJECT,
      chapter: 7,
      district: 'Middle District of Florida',
      court: 'flmb',
      division: 'tampa',
      status: 'intake',
      createdAt: '2026-10-01T10:00:00.000000Z',
      updatedAt: '2026-10-01T10:00:00.000000Z',
    };
    const stub = stubFetch(() => jsonResponse(copy, 201));

    const opened = await lifecycleClient(stub).copyCase(CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/copy`);
    expect(opened).toEqual(copy);
  });
});

describe('case assignment', () => {
  const CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const SUBJECT_ID = 'b0b00000-0000-4000-8000-00000000b0b0';

  test('GETs the assignees and maps subjects, not names', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          assignees: [
            {
              subject: SUBJECT_ID,
              assignedAt: '2026-07-23T09:15:00.123Z',
              assignedBy: 'a11c0000-0000-4000-8000-00000000a11c',
            },
          ],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const assignees = await client.listCaseAssignees(CASE_ID);

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/assignees`);
    // Names come from listFirmDirectory. A display name copied onto an
    // assignment would go stale the moment somebody is renamed.
    expect(Object.keys(assignees[0]!).sort()).toEqual(['assignedAt', 'assignedBy', 'subject']);
  });

  test('PUTs to link, with both path segments encoded exactly once', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.assignCase('case/with slash', 'sub ject');

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/case%2Fwith%20slash/assignees/sub%20ject`);
  });

  test('DELETEs to unlink', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.unassignCase(CASE_ID, SUBJECT_ID)).resolves.toBeUndefined();
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/assignees/${SUBJECT_ID}`);
  });
});

// Tasks (issue #356 / 14.4), pinned against
// services/api/src/insolvia_api/api/routes/tasks.py and
// packages/insolvia_core/src/insolvia_core/tasks.py.
describe('tasks', () => {
  const CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const TASK_ID = '00000000-0000-4000-8000-0000000000ta';
  const ASSIGNEE = 'b0b00000-0000-4000-8000-00000000b0b0';

  /** The literal `schemas/tasks.Task` shape for a fully-populated, not-done task. */
  const TASK = {
    id: TASK_ID,
    caseId: CASE_ID,
    subject: 'Get the vehicle payoff',
    description: 'Call the lender listed on the credit report.',
    dueDate: '2026-10-01',
    assigneeSubject: ASSIGNEE,
    formSeries: 'b106d',
    done: false,
    overdue: false,
    createdAt: '2026-09-01T00:00:00.000000Z',
    updatedAt: '2026-09-01T00:00:00.000000Z',
    createdBy: 'a11c0000-0000-4000-8000-00000000a11c',
  };

  /** A bare task — every optional member absent, never null. */
  const BARE_TASK = {
    id: TASK_ID,
    caseId: CASE_ID,
    subject: 'Follow up',
    done: false,
    overdue: false,
    createdAt: '2026-09-01T00:00:00.000000Z',
    updatedAt: '2026-09-01T00:00:00.000000Z',
    createdBy: 'a11c0000-0000-4000-8000-00000000a11c',
  };

  test('POSTs a task with only subject required, and maps the created record', async () => {
    const stub = stubFetch(() => jsonResponse(BARE_TASK, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const task = await client.createTask(CASE_ID, { subject: 'Follow up' });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/tasks`);
    expect(seen.headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(seen.body)).toEqual({ subject: 'Follow up' });
    expect(task).toEqual(BARE_TASK);
    expect('description' in task).toBe(false);
    expect('completedAt' in task).toBe(false);
  });

  test('POSTs every optional field when supplied', async () => {
    const stub = stubFetch(() => jsonResponse(TASK, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.createTask(CASE_ID, {
      subject: 'Get the vehicle payoff',
      description: 'Call the lender listed on the credit report.',
      dueDate: '2026-10-01',
      assigneeSubject: ASSIGNEE,
      formSeries: 'b106d',
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      subject: 'Get the vehicle payoff',
      description: 'Call the lender listed on the credit report.',
      dueDate: '2026-10-01',
      assigneeSubject: ASSIGNEE,
      formSeries: 'b106d',
    });
  });

  test('GETs every task of a case', async () => {
    const stub = stubFetch(() => jsonResponse({ tasks: [TASK, BARE_TASK] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const tasks = await client.listTasks(CASE_ID);

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/tasks`);
    expect(tasks).toEqual([TASK, BARE_TASK]);
  });

  test('GETs one task, with both path segments encoded', async () => {
    const stub = stubFetch(() => jsonResponse(TASK, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const task = await client.getTask('case/with slash', 'task id');

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/case%2Fwith%20slash/tasks/task%20id`);
    expect(task).toEqual(TASK);
  });

  test('PATCHes only the fields the caller actually names', async () => {
    const stub = stubFetch(() => jsonResponse(TASK, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.updateTask(CASE_ID, TASK_ID, { subject: 'Renamed' });

    expect(stub.lastRequest().method).toBe('PATCH');
    expect(JSON.parse(stub.lastRequest().body)).toEqual({ subject: 'Renamed' });
  });

  test('PATCH sends an explicit null to clear a nullable field, distinct from omitting it', async () => {
    const stub = stubFetch(() => jsonResponse(BARE_TASK, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    // Only dueDate is named — description/assigneeSubject/formSeries are
    // absent from the request object entirely and must not appear in the
    // JSON body at all, the same "leave unchanged" contract the server reads.
    await client.updateTask(CASE_ID, TASK_ID, { dueDate: null });

    const body = JSON.parse(stub.lastRequest().body);
    expect(body).toEqual({ dueDate: null });
    expect('description' in body).toBe(false);
    expect('assigneeSubject' in body).toBe(false);
  });

  test('PATCH completes a task with `done: true`', async () => {
    const completed = {
      ...TASK,
      done: true,
      overdue: false,
      completedAt: '2026-09-05T00:00:00.000000Z',
    };
    const stub = stubFetch(() => jsonResponse(completed, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const task = await client.updateTask(CASE_ID, TASK_ID, { done: true });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({ done: true });
    expect(task.done).toBe(true);
    expect(task.completedAt).toBe('2026-09-05T00:00:00.000000Z');
  });

  test('DELETEs a task', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.deleteTask(CASE_ID, TASK_ID)).resolves.toBeUndefined();
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/tasks/${TASK_ID}`);
  });

  test('GETs /v1/me/tasks — assigned to the caller across reachable cases', async () => {
    const stub = stubFetch(() => jsonResponse({ tasks: [TASK] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const tasks = await client.listMyTasks();

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/tasks`);
    expect(tasks).toEqual([TASK]);
  });

  test('GETs /v1/me/tasks with no query for scope: "mine" — the server default', async () => {
    const stub = stubFetch(() => jsonResponse({ tasks: [] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.listMyTasks({ scope: 'mine' });

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/tasks`);
  });

  test("GETs /v1/me/tasks?scope=firm — the dashboard's firm-wide toggle", async () => {
    const stub = stubFetch(() => jsonResponse({ tasks: [TASK] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const tasks = await client.listMyTasks({ scope: 'firm' });

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/tasks?scope=firm`);
    expect(tasks).toEqual([TASK]);
  });

  test('an overdue task decodes overdue: true verbatim', async () => {
    const overdue = { ...TASK, dueDate: '2000-01-01', overdue: true };
    const stub = stubFetch(() => jsonResponse(overdue, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const task = await client.getTask(CASE_ID, TASK_ID);
    expect(task.overdue).toBe(true);
  });
});

// The generic case-collection endpoints (issue #249) are pinned against
// services/api/src/insolvia_api/api/routes/case_entities.py and
// .../core/{case_entities,case_collections,creditors,claims,sofa,...}.py.
// The bodies follow the debtor rules exactly: snake_case, absent means
// absent, provenance always present on a response and required per populated
// field on a request.
const ENTITY_CASE_ID = 'b4e2f0a1-5c3d-4e2f-8b90-7d9f1e2a3b4c';
const ENTITY_ID = '8dae7780-8536-41ef-a55c-f180d2a01bf8';

/** A saved creditor as `entity_json` builds it. */
const CREDITOR_RECORD = {
  id: ENTITY_ID,
  case_id: ENTITY_CASE_ID,
  created_at: '2026-09-01T10:00:00.123456Z',
  updated_at: '2026-09-01T10:00:00.123456Z',
  provenance: {
    name: { source: 'staff_typed' },
    'address.line1': { source: 'staff_typed' },
  },
  amended: false,
  name: 'Example Bank',
  address: { line1: '1 Example Way' },
};

describe('addCaseEntity', () => {
  const REQUEST = {
    name: 'Example Bank',
    address: { line1: '1 Example Way' },
    provenance: {
      name: { source: 'staff_typed' },
      'address.line1': { source: 'staff_typed' },
    },
  } as const;

  test('POSTs /v1/cases/{caseId}/{collection} and maps the 201', async () => {
    const stub = stubFetch(() => jsonResponse(CREDITOR_RECORD, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.addCaseEntity(ENTITY_CASE_ID, 'creditors', REQUEST);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/creditors`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.headers.get('content-type')).toMatch(/^application\/json/);
    expect(JSON.parse(seen.body)).toEqual({
      name: 'Example Bank',
      address: { line1: '1 Example Way' },
      provenance: REQUEST.provenance,
    });
    expect(saved).toEqual(CREDITOR_RECORD);
  });

  test('prunes absent members and empty sub-objects from the request', async () => {
    // Mirrors the server's own prune, so the record sent and the record
    // returned compare equal. `false` survives — it is an answer.
    const stub = stubFetch(() => jsonResponse(CREDITOR_RECORD, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.addCaseEntity(ENTITY_CASE_ID, 'claims', {
      creditor_id: undefined,
      contingent: false,
      notice_parties: [],
      provenance: { contingent: { source: 'staff_typed' } },
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      contingent: false,
      provenance: { contingent: { source: 'staff_typed' } },
    });
  });

  test('a sofa entry sends its typed payload verbatim', async () => {
    const RECORD = {
      id: ENTITY_ID,
      case_id: ENTITY_CASE_ID,
      created_at: '2026-09-01T10:00:00.123456Z',
      updated_at: '2026-09-01T10:00:00.123456Z',
      provenance: {
        entry_type: { source: 'staff_typed' },
        'payload.recipient.name': { source: 'staff_typed' },
        'payload.value': { source: 'staff_typed' },
      },
      amended: false,
      entry_type: 'gift',
      payload: { recipient: { name: 'Example Recipient' }, value: '700.00' },
    };
    const stub = stubFetch(() => jsonResponse(RECORD, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.addCaseEntity(ENTITY_CASE_ID, 'sofa_entries', {
      entry_type: 'gift',
      payload: { recipient: { name: 'Example Recipient' }, value: '700.00' },
      provenance: {
        entry_type: { source: 'staff_typed' },
        'payload.recipient.name': { source: 'staff_typed' },
        'payload.value': { source: 'staff_typed' },
      },
    });

    expect(JSON.parse(stub.lastRequest().body).payload).toEqual({
      recipient: { name: 'Example Recipient' },
      value: '700.00',
    });
    expect(saved).toEqual(RECORD);
  });

  // ── The amended flag (issue #370) ────────────────────────────

  test('amended is sent only when the caller sets it', async () => {
    const stub = stubFetch(() => jsonResponse(CREDITOR_RECORD, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.addCaseEntity(ENTITY_CASE_ID, 'creditors', REQUEST);

    expect(JSON.parse(stub.lastRequest().body)).not.toHaveProperty('amended');
  });

  test('amended: true is sent verbatim, like any other boolean', async () => {
    const stub = stubFetch(() => jsonResponse({ ...CREDITOR_RECORD, amended: true }, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.addCaseEntity(ENTITY_CASE_ID, 'creditors', {
      ...REQUEST,
      amended: true,
    });

    expect(JSON.parse(stub.lastRequest().body).amended).toBe(true);
    expect(saved.amended).toBe(true);
  });

  test('a 409 for setting amended before the case is filed becomes ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ConflictError',
          message:
            "amended can only be set once the case is filed — this case's status is 'intake'.",
        },
        409,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(
        client.addCaseEntity(ENTITY_CASE_ID, 'creditors', { ...REQUEST, amended: true }),
      ),
    );
    expect(error.statusCode).toBe(409);
  });

  test('a 400 with fields becomes ApiValidationException keyed by field path', async () => {
    // The server's shape for a missing provenance entry — the failure a
    // caller that skipped staffTypedProvenance sees.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: { 'provenance.name': 'This field has a value but no provenance.' },
        },
        400,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiValidationException(
      await rejection(client.addCaseEntity(ENTITY_CASE_ID, 'creditors', { name: 'X' })),
    );
    expect(error.fields['provenance.name']).toBe('This field has a value but no provenance.');
  });

  test('staffTypedProvenance covers an entity body, ready to send', async () => {
    // The same walk the debtor uses works for every collection — the sample
    // here carries a nested object, a boolean false, and a plain string list
    // (attributed whole, the employer_ids rule).
    const body = {
      name: 'Example Cosigner',
      address: { city: 'Exampleville' },
      claim_ids: ['cl-1', 'cl-2'],
    };
    expect(staffTypedProvenance(body)).toEqual({
      name: { source: 'staff_typed' },
      'address.city': { source: 'staff_typed' },
      claim_ids: { source: 'staff_typed' },
    });
  });
});

describe('listCaseEntities', () => {
  test('GETs the collection and unwraps its own envelope key', async () => {
    const stub = stubFetch(() => jsonResponse({ creditors: [CREDITOR_RECORD] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const listed = await client.listCaseEntities(ENTITY_CASE_ID, 'creditors');

    expect(stub.lastRequest().method).toBe('GET');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/creditors`);
    expect(listed).toEqual([CREDITOR_RECORD]);
  });

  test('an empty collection is an empty array, not a failure', async () => {
    const stub = stubFetch(() => jsonResponse({ expenses: [] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.listCaseEntities(ENTITY_CASE_ID, 'expenses')).resolves.toEqual([]);
  });

  test('a response missing the collection key is a contract failure', async () => {
    // The envelope is keyed by the collection's own name; `{"entities": []}`
    // would be a different server.
    const stub = stubFetch(() => jsonResponse({ entities: [] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.listCaseEntities(ENTITY_CASE_ID, 'creditors')),
    );
    expect(error.message).toContain('creditors');
  });
});

describe('getCaseEntity / putCaseEntity / deleteCaseEntity', () => {
  test('GETs one record by id, with every segment encoded', async () => {
    const stub = stubFetch(() => jsonResponse(CREDITOR_RECORD, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.getCaseEntity('id with spaces/slash', 'creditors', 'entity/id');

    expect(stub.lastRequest().url).toBe(
      `${BASE_URL}/v1/cases/id%20with%20spaces%2Fslash/creditors/entity%2Fid`,
    );
  });

  test('PUTs the whole record and maps the 200', async () => {
    const renamed = { ...CREDITOR_RECORD, name: 'Renamed Bank' };
    const stub = stubFetch(() => jsonResponse(renamed, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.putCaseEntity(ENTITY_CASE_ID, 'creditors', ENTITY_ID, {
      name: 'Renamed Bank',
      address: { line1: '1 Example Way' },
      provenance: {
        name: { source: 'staff_typed' },
        'address.line1': { source: 'staff_typed' },
      },
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/creditors/${ENTITY_ID}`);
    expect(saved).toEqual(renamed);
  });

  test('a PUT to an id the server never minted surfaces the 404', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'record not found' }, 404),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.putCaseEntity(ENTITY_CASE_ID, 'creditors', 'never-minted', {})),
    );
    expect(error.statusCode).toBe(404);
  });

  test('DELETEs one record and resolves on the bodyless 204', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(
      client.deleteCaseEntity(ENTITY_CASE_ID, 'creditors', ENTITY_ID),
    ).resolves.toBeUndefined();
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(
      `${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/creditors/${ENTITY_ID}`,
    );
  });

  test('no access token throws without calling fetch at all', async () => {
    const stub = stubFetch(() => jsonResponse(CREDITOR_RECORD, 200));
    const client = new InsolviaApiClient(BASE_URL, { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.getCaseEntity(ENTITY_CASE_ID, 'creditors', ENTITY_ID)),
    );
    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

// Notes (issue 14.5 / #357). `note_json` never carries a `provenance` key —
// unlike CREDITOR_RECORD above, so the contract below pins its absence, not
// just its presence with a particular shape.
const NOTE_RECORD = {
  id: '3fbb3f0a-8e2e-4a3f-9f9e-9b6f6b2d5a1e',
  case_id: ENTITY_CASE_ID,
  created_at: '2026-09-01T10:00:00.123456Z',
  updated_at: '2026-09-01T10:00:00.123456Z',
  author_subject: '00000000-0000-4000-8000-00000000a11c',
  author_name: 'Alice Attorney',
  text: 'Called the client about the car loan.',
  form_series: 'form/b106g',
};

describe('addNote', () => {
  test('POSTs /v1/cases/{caseId}/notes and maps the 201', async () => {
    const stub = stubFetch(() => jsonResponse(NOTE_RECORD, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.addNote(ENTITY_CASE_ID, {
      text: 'Called the client about the car loan.',
      form_series: 'form/b106g',
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/notes`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(JSON.parse(seen.body)).toEqual({
      text: 'Called the client about the car loan.',
      form_series: 'form/b106g',
    });
    // There is no author field on the request at all — nothing to omit,
    // nothing to spoof. The server stamps it.
    expect(Object.keys(JSON.parse(seen.body))).not.toContain('author_subject');
    expect(saved).toEqual(NOTE_RECORD);
  });

  test('a case-level note omits form_series from the request', async () => {
    const stub = stubFetch(() => jsonResponse({ ...NOTE_RECORD, form_series: undefined }, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.addNote(ENTITY_CASE_ID, { text: 'A case-level note.' });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({ text: 'A case-level note.' });
  });
});

describe('listNotes', () => {
  test('GETs the case and unwraps the notes envelope', async () => {
    const stub = stubFetch(() => jsonResponse({ notes: [NOTE_RECORD] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const listed = await client.listNotes(ENTITY_CASE_ID);

    expect(stub.lastRequest().method).toBe('GET');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/notes`);
    expect(listed).toEqual([NOTE_RECORD]);
  });
});

describe('putNote / deleteNote', () => {
  test('PUTs the whole note and maps the 200', async () => {
    const edited = { ...NOTE_RECORD, text: 'Corrected note.' };
    const stub = stubFetch(() => jsonResponse(edited, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const saved = await client.putNote(ENTITY_CASE_ID, NOTE_RECORD.id, {
      text: 'Corrected note.',
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/notes/${NOTE_RECORD.id}`);
    expect(saved).toEqual(edited);
    // Authorship is unaffected — the server keeps the stored author.
    expect(saved.author_subject).toBe(NOTE_RECORD.author_subject);
  });

  test('a PUT/DELETE refused by the ownership rule surfaces the 403', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ForbiddenError',
          message: 'only the author or a firm admin may change this note',
        },
        403,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(
      await rejection(client.putNote(ENTITY_CASE_ID, NOTE_RECORD.id, { text: 'x' })),
    );
    expect(error.statusCode).toBe(403);
  });

  test('DELETEs one note and resolves on the bodyless 204', async () => {
    const stub = stubFetch(() => new Response(null, { status: 204 }));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.deleteNote(ENTITY_CASE_ID, NOTE_RECORD.id)).resolves.toBeUndefined();
    expect(stub.lastRequest().method).toBe('DELETE');
    expect(stub.lastRequest().url).toBe(
      `${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/notes/${NOTE_RECORD.id}`,
    );
  });

  test('no access token throws without calling fetch at all', async () => {
    const stub = stubFetch(() => jsonResponse(NOTE_RECORD, 200));
    const client = new InsolviaApiClient(BASE_URL, { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.putNote(ENTITY_CASE_ID, NOTE_RECORD.id, { text: 'x' })),
    );
    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('getCreditorMatrix', () => {
  // The literal 200 body routes/creditor_matrix.py answers when every
  // creditor is mailable — content is the exact CRLF text of the .txt file.
  const GENERATED = {
    fileName: 'creditor-matrix.txt',
    creditorCount: 1,
    duplicatesOmitted: 0,
    problems: [],
    content: 'Example Bank\r\nPO Box 15168\r\nWilmington DE 19850\r\n',
  };

  test('GETs /v1/cases/{caseId}/creditor-matrix and maps the file outcome', async () => {
    const stub = stubFetch(() => jsonResponse(GENERATED, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const matrix = await client.getCreditorMatrix(ENTITY_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/creditor-matrix`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');

    expect(matrix).toEqual(GENERATED);
  });

  test('a refused matrix carries problems and NO content member at all', async () => {
    // The server omits `content` rather than sending null; the case-level
    // problem (no creditors) likewise omits `creditorId`.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          fileName: 'creditor-matrix.txt',
          creditorCount: 0,
          duplicatesOmitted: 0,
          problems: [
            {
              creditorId: ENTITY_ID,
              field: 'address.state',
              message: 'A state is required.',
            },
            {
              field: 'creditors',
              message:
                'The case has no creditors — a matrix must list every creditor before it can be filed.',
            },
          ],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const matrix = await client.getCreditorMatrix(ENTITY_CASE_ID);

    expect('content' in matrix).toBe(false);
    expect(matrix.problems).toHaveLength(2);
    expect(matrix.problems[0]).toEqual({
      creditorId: ENTITY_ID,
      field: 'address.state',
      message: 'A state is required.',
    });
    expect(matrix.problems[1] !== undefined && 'creditorId' in matrix.problems[1]).toBe(false);
  });

  test('URL-encodes the caseId into the path', async () => {
    const stub = stubFetch(() => jsonResponse(GENERATED, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.getCreditorMatrix('id with spaces/slash');

    expect(new URL(stub.lastRequest().url).pathname).toBe(
      '/v1/cases/id%20with%20spaces%2Fslash/creditor-matrix',
    );
  });

  test('a foreign or unknown case surfaces the 404', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'case not found' }, 404),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.getCreditorMatrix(ENTITY_CASE_ID)));
    expect(error.statusCode).toBe(404);
    expect(error.message).toContain('case not found');
  });

  test('no access token throws without calling fetch at all', async () => {
    const stub = stubFetch(() => jsonResponse(GENERATED, 200));
    const client = new InsolviaApiClient(BASE_URL, { fetch: stub.fetch });

    const error = asApiUnauthorizedException(
      await rejection(client.getCreditorMatrix(ENTITY_CASE_ID)),
    );
    expect(stub.callCount()).toBe(0);
    expect(error.source).toBe('client');
  });
});

describe('the case-collection enums', () => {
  test('CASE_COLLECTIONS mirrors core/case_collections.py, in order', () => {
    expect(CASE_COLLECTIONS).toEqual([
      'creditors',
      'claims',
      'assets',
      'employments',
      'pay_period_records',
      'income_summaries',
      'households',
      'expenses',
      'dependents',
      'codebtors',
      'sofa_entries',
      'petitions',
      'prior_cases',
      'related_cases',
      'sole_proprietorships',
      'filing_professionals',
      'exemptions',
      'contract_leases',
      'community_household_members',
      'other_income_records',
      'means_test_inputs',
      'plans',
    ]);
  });

  test('the income-history enums mirror core/income.py', () => {
    expect(OTHER_INCOME_CATEGORIES).toEqual([
      'alimony_maintenance',
      'household_contributions',
      'business',
      'rental',
      'interest_dividends_royalties',
      'unemployment',
      'pension_retirement',
      'other',
    ]);
    expect(EXCLUDED_INCOME_CATEGORIES).toEqual([
      'social_security_act_benefit',
      'veterans_disability_compensation',
      'war_crime_victim_payment',
      'terrorism_victim_payment',
    ]);
  });

  test('the B101 enums mirror core/petitions.py, member for member', () => {
    expect(FEE_HANDLING).toEqual(['full', 'installments', 'waiver']);
    expect(BUSINESS_TYPES).toEqual([
      'health_care_business',
      'single_asset_real_estate',
      'stockbroker',
      'commodity_broker',
      'none_of_the_above',
    ]);
    expect(SMALL_BUSINESS_STATUSES).toEqual([
      'not_filing_under_chapter_11',
      'chapter_11_not_small_business',
      'chapter_11_small_business',
      'chapter_11_subchapter_v',
    ]);
    expect(DEBT_CHARACTERS).toEqual(['consumer', 'business', 'other']);
    expect(FILING_PROFESSIONAL_ROLES).toEqual(['attorney', 'bankruptcy_petition_preparer']);
    // The estimate bands are the form's own printed brackets; ten creditor
    // bands, twelve dollar bands shared by lines 19 and 20.
    expect(ESTIMATED_CREDITORS_BANDS).toHaveLength(10);
    expect(ESTIMATED_CREDITORS_BANDS[0]).toBe('1_49');
    expect(ESTIMATED_CREDITORS_BANDS[9]).toBe('more_than_100000');
    expect(ESTIMATED_DOLLAR_BANDS).toHaveLength(12);
    expect(ESTIMATED_DOLLAR_BANDS[0]).toBe('0_50000');
    expect(ESTIMATED_DOLLAR_BANDS[11]).toBe('more_than_50000000000');
  });

  test('SOFA_ENTRY_TYPES mirrors the dispatch table in core/sofa.py', () => {
    // Member for member: a type added to one side and not the other must
    // fail here, because the app's picker renders THIS list.
    expect(SOFA_ENTRY_TYPES).toEqual([
      'marital_status',
      'prior_address',
      'community_property_residence',
      'income_by_period',
      'consumer_debt_declaration',
      'creditor_payment',
      'insider_payment',
      'insider_benefit_payment',
      'lawsuit',
      'repossession',
      'setoff',
      'receivership',
      'gift',
      'charitable_contribution',
      'loss',
      'consultant_payment',
      'creditor_assistance_payment',
      'property_transfer',
      'self_settled_trust',
      'closed_account',
      'safe_deposit_box',
      'storage_unit',
      'held_for_another',
      'environmental_notice',
      'environmental_proceeding',
      'business_connection',
      'financial_statement_issued',
    ]);
  });

  test('CLAIM_CLASSES mirrors core/claims.py', () => {
    expect(CLAIM_CLASSES).toEqual(['secured', 'priority_unsecured', 'nonpriority_unsecured']);
  });

  test('INTENTIONS mirrors core/claims.py', () => {
    expect(INTENTIONS).toEqual(['surrender', 'retain_redeem', 'retain_reaffirm', 'retain_other']);
  });

  test('a secured claim sends its collateral reference, order, override and intention', async () => {
    // The five members issue #345 added, as core/claims.py reads them:
    // `lien_position` is the one JSON NUMBER on a claim (a whole number, like
    // a dependent's age), every amount stays a string.
    const stub = stubFetch(() => jsonResponse(CREDITOR_RECORD, 201));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await client.addCaseEntity(ENTITY_CASE_ID, 'claims', {
      claim_class: 'secured',
      amount: '12000.00',
      asset_id: 'asset-0001',
      lien_position: 2,
      unsecured_amount_override: '3000.00',
      intention: 'retain_reaffirm',
      intention_explanation: 'Payments are current.',
      provenance: {
        claim_class: { source: 'staff_typed' },
        amount: { source: 'staff_typed' },
        asset_id: { source: 'staff_typed' },
        lien_position: { source: 'staff_typed' },
        unsecured_amount_override: { source: 'staff_typed' },
        intention: { source: 'staff_typed' },
        intention_explanation: { source: 'staff_typed' },
      },
    });

    const body = JSON.parse(stub.lastRequest().body);
    expect(body.asset_id).toBe('asset-0001');
    expect(body.lien_position).toBe(2);
    expect(body.unsecured_amount_override).toBe('3000.00');
    expect(body.intention).toBe('retain_reaffirm');
    expect(body.intention_explanation).toBe('Payments are current.');
  });

  test('CONTRACT_LEASE_INTENTIONS mirrors core/contract_leases.py', () => {
    expect(CONTRACT_LEASE_INTENTIONS).toEqual(['assume', 'reject']);
  });
});

// ---------------------------------------------------------------------------
// Extraction review (issue 8.9). Pinned against services/api/.../routes/
// extraction_review.py and insolvia_core/candidates.py (`candidate_json`):
// the queue listing with its source context, the status filter, the review
// POST's exact body, the accepted/corrected/rejected answers, and the 403
// that means the `extraction_review` permission — not linkage — refused.
// ---------------------------------------------------------------------------

describe('the extraction review endpoints', () => {
  const REVIEW_CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const CANDIDATE_ID = 'c1d2e3f4-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
  const RECORD_ID = 'd2e3f4a5-6b7c-4d8e-9f0a-1b2c3d4e5f6a';

  /** One pending row — the literal `candidate_json` the listing returns. */
  const PENDING_CANDIDATE = {
    id: CANDIDATE_ID,
    entityType: 'creditors',
    status: 'pending',
    payload: { name: 'First Example Bank', address: { city: 'Exampleville' } },
    origin: {
      channel: 'extraction',
      appClientId: 'claude-opus-5',
      subject: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    },
    createdAt: '2026-09-04T10:00:00.000000Z',
    updatedAt: '2026-09-04T10:00:00.000000Z',
    documentId: 'e5f6a7b8-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
    confidence: 0.95,
    locator: { document_id: 'e5f6a7b8-9c0d-4e1f-8a2b-3c4d5e6f7a8b', page: 2 },
  };

  test('GETs the queue with the status filter, and maps the source context', async () => {
    const stub = stubFetch(() => jsonResponse({ candidates: [PENDING_CANDIDATE] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const candidates = await client.listExtractionCandidates(REVIEW_CASE_ID, 'pending');

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(
      `${BASE_URL}/v1/cases/${REVIEW_CASE_ID}/extraction/candidates?status=pending`,
    );
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(candidates).toHaveLength(1);
    const row = candidates[0]!;
    expect(row.id).toBe(CANDIDATE_ID);
    expect(row.entityType).toBe('creditors');
    expect(row.status).toBe('pending');
    expect(row.payload).toEqual(PENDING_CANDIDATE.payload);
    expect(row.origin).toEqual({
      channel: 'extraction',
      appClientId: 'claude-opus-5',
      subject: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
    });
    expect(row.documentId).toBe(PENDING_CANDIDATE.documentId);
    expect(row.confidence).toBe(0.95);
    // The locator's page is surfaced; the document id already rides
    // `documentId`.
    expect(row.locatorPage).toBe(2);
    // Absent stays absent, never null.
    expect('confirmedBy' in row).toBe(false);
    expect('resultingRecordId' in row).toBe(false);
  });

  test('an unfiltered listing sends no query string', async () => {
    const stub = stubFetch(() => jsonResponse({ candidates: [] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    await client.listExtractionCandidates(REVIEW_CASE_ID);
    expect(stub.lastRequest().url).toBe(
      `${BASE_URL}/v1/cases/${REVIEW_CASE_ID}/extraction/candidates`,
    );
  });

  test('POSTs an accept with only the action, and maps candidate plus record', async () => {
    const accepted = {
      ...PENDING_CANDIDATE,
      status: 'accepted',
      confirmedBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      confirmedAt: '2026-09-04T11:00:00.000000Z',
      resultingRecordId: RECORD_ID,
    };
    const record = {
      id: RECORD_ID,
      case_id: REVIEW_CASE_ID,
      created_at: '2026-09-04T11:00:00.000000Z',
      updated_at: '2026-09-04T11:00:00.000000Z',
      provenance: { name: { source: 'ai_extracted' } },
      name: 'First Example Bank',
    };
    const stub = stubFetch(() => jsonResponse({ candidate: accepted, record }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const reviewed = await client.reviewExtractionCandidate(REVIEW_CASE_ID, CANDIDATE_ID, {
      action: 'accept',
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(
      `${BASE_URL}/v1/cases/${REVIEW_CASE_ID}/extraction/candidates/${CANDIDATE_ID}/review`,
    );
    expect(JSON.parse(seen.body)).toEqual({ action: 'accept' });
    expect(reviewed.candidate.status).toBe('accepted');
    expect(reviewed.candidate.resultingRecordId).toBe(RECORD_ID);
    expect(reviewed.record).toEqual(record);
  });

  test('a correction rides the accept, and the corrected answer carries it back', async () => {
    const corrected = {
      ...PENDING_CANDIDATE,
      status: 'corrected',
      confirmedBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      confirmedAt: '2026-09-04T11:00:00.000000Z',
      correctedPayload: { name: 'First Example Bank NA' },
      resultingRecordId: RECORD_ID,
    };
    const stub = stubFetch(() => jsonResponse({ candidate: corrected, record: {} }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const reviewed = await client.reviewExtractionCandidate(REVIEW_CASE_ID, CANDIDATE_ID, {
      action: 'accept',
      correctedPayload: { name: 'First Example Bank NA' },
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      action: 'accept',
      correctedPayload: { name: 'First Example Bank NA' },
    });
    expect(reviewed.candidate.status).toBe('corrected');
    expect(reviewed.candidate.correctedPayload).toEqual({ name: 'First Example Bank NA' });
  });

  test('a reject answers the candidate alone, with no record', async () => {
    const rejected = {
      ...PENDING_CANDIDATE,
      status: 'rejected',
      confirmedBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      confirmedAt: '2026-09-04T11:00:00.000000Z',
    };
    const stub = stubFetch(() => jsonResponse({ candidate: rejected }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const reviewed = await client.reviewExtractionCandidate(REVIEW_CASE_ID, CANDIDATE_ID, {
      action: 'reject',
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({ action: 'reject' });
    expect(reviewed.candidate.status).toBe('rejected');
    expect('record' in reviewed).toBe(false);
  });

  test('the confirm-the-creditor-first refusal surfaces per field', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: {
            creditor_id:
              'This record references another extracted candidate (creditors) that has not been accepted yet — review that one first.',
          },
        },
        400,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = await client
      .reviewExtractionCandidate(REVIEW_CASE_ID, CANDIDATE_ID, { action: 'accept' })
      .then(() => null)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiValidationException);
    expect(Object.keys((error as ApiValidationException).fields)).toEqual(['creditor_id']);
  });

  test('an already-reviewed candidate answers 409, a hidden feature 403', async () => {
    for (const [status, body] of [
      [409, { error: 'ConflictError', message: 'candidate has already been reviewed' }],
      [403, { error: 'ForbiddenError', message: 'your firm has not granted you access' }],
    ] as const) {
      const stub = stubFetch(() => jsonResponse(body, status));
      const client = new InsolviaApiClient(BASE_URL, {
        fetch: stub.fetch,
        accessToken: () => ACCESS_TOKEN,
      });
      const error = await client
        .reviewExtractionCandidate(REVIEW_CASE_ID, CANDIDATE_ID, { action: 'accept' })
        .then(() => null)
        .catch((thrown: unknown) => thrown);
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).statusCode).toBe(status);
    }
  });

  test('accepting an extraction job names its document, and the Job carries it back', async () => {
    const job = {
      id: 'e7f6d5c4-3b2a-4190-8f7e-6d5c4b3a2918',
      kind: 'document_extraction',
      status: 'queued',
      createdBy: '3c9a1f7e-0d52-4a18-b6c3-9e14f7a20b55',
      attempts: 0,
      createdAt: '2026-09-04T09:15:00.123Z',
      updatedAt: '2026-09-04T09:15:00.123Z',
      documentId: 'e5f6a7b8-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
    };
    const stub = stubFetch(() => jsonResponse(job, 202));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const accepted = await client.acceptCaseJob(REVIEW_CASE_ID, 'document_extraction', {
      documentId: 'e5f6a7b8-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      kind: 'document_extraction',
      documentId: 'e5f6a7b8-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
    });
    expect(accepted).toEqual(job);
  });
});

describe('getCaseSummary', () => {
  // The literal 200 body routes/case_summary.py answers for a bare case: every
  // total zero, and the completeness gate's first structural refusal. Copied
  // from the route, not inferred — `str(Decimal("0"))` really is "0" and not
  // "0.00", and a decoder written against the prettier guess would be wrong.
  const BARE = {
    readyToFile: false,
    problems: [
      {
        source: 'debtors',
        message:
          "The case has no Debtor 1 record — every form in the packet prints the debtor's name.",
      },
    ],
    totals: {
      realEstate: '0',
      personalProperty: '0',
      assets: '0',
      totalExempt: '0',
      totalNonExempt: '0',
      secured: '0',
      priorityUnsecured: '0',
      nonpriorityUnsecured: '0',
      liabilities: '0',
      monthlyIncome: '0',
      monthlyExpenses: '0',
      monthlyExcess: '0',
    },
    // `liens_json` on a case with no secured claims: both lists present and
    // empty, never omitted (issue #345).
    liens: { claims: [], assets: [] },
  };

  test('GETs /v1/cases/{caseId}/summary and maps the whole body', async () => {
    const stub = stubFetch(() => jsonResponse(BARE, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const summary = await client.getCaseSummary(ENTITY_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/summary`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');

    expect(summary).toEqual(BARE);
  });

  test('keeps every total a string, digit for digit', async () => {
    // The whole reason these are strings on the wire. `8412.66` through a JSON
    // number is a double, and this is money on a bankruptcy filing.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...BARE,
          totals: { ...BARE.totals, nonpriorityUnsecured: '8412.66', liabilities: '8412.66' },
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const summary = await client.getCaseSummary(ENTITY_CASE_ID);

    expect(summary.totals.nonpriorityUnsecured).toBe('8412.66');
    expect(typeof summary.totals.liabilities).toBe('string');
  });

  test('rejects a total sent as a JSON number rather than coercing it', async () => {
    // A server that started sending these as numbers is a silent precision bug
    // on money; this boundary is what turns it into a loud one.
    const stub = stubFetch(() =>
      jsonResponse({ ...BARE, totals: { ...BARE.totals, liabilities: 8412.66 } }, 200),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseSummary(ENTITY_CASE_ID)).rejects.toThrow();
  });

  test('a problem omits itemId and field rather than sending them null', async () => {
    // problem_json's optional-key rule: absent, never null. A decoder that
    // accepted null would let `itemId: null` reach a screen as a record id.
    const stub = stubFetch(() => jsonResponse(BARE, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const summary = await client.getCaseSummary(ENTITY_CASE_ID);

    expect(summary.problems[0]).not.toHaveProperty('itemId');
    expect(summary.problems[0]).not.toHaveProperty('field');
  });

  test('carries itemId and field when one record owns the fix', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...BARE,
          problems: [
            {
              source: 'claims',
              itemId: ENTITY_ID,
              field: 'amount',
              message: 'A claim needs an amount.',
            },
          ],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const summary = await client.getCaseSummary(ENTITY_CASE_ID);

    expect(summary.problems[0]).toEqual({
      source: 'claims',
      itemId: ENTITY_ID,
      field: 'amount',
      message: 'A claim needs an amount.',
    });
  });

  test('a ready case has no problems', async () => {
    const stub = stubFetch(() => jsonResponse({ ...BARE, readyToFile: true, problems: [] }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const summary = await client.getCaseSummary(ENTITY_CASE_ID);

    expect(summary.readyToFile).toBe(true);
    expect(summary.problems).toEqual([]);
  });

  test('carries the lien figures, the same block getCaseLiens returns', async () => {
    const stub = stubFetch(() => jsonResponse({ ...BARE, liens: LIENS }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const summary = await client.getCaseSummary(ENTITY_CASE_ID);

    expect(summary.liens).toEqual(LIENS);
  });

  test('the monthly excess can be negative, and stays a string', async () => {
    // 106I line 12 minus 106J line 22c — a debtor with no excess is a fact,
    // not an error, and it is still a decimal STRING like every other figure.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...BARE,
          totals: {
            ...BARE.totals,
            monthlyIncome: '1000.00',
            monthlyExpenses: '1500.00',
            monthlyExcess: '-500.00',
          },
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const summary = await client.getCaseSummary(ENTITY_CASE_ID);

    expect(summary.totals.monthlyExcess).toBe('-500.00');
    expect(typeof summary.totals.monthlyExcess).toBe('string');
  });
});

// ---------------------------------------------------------------------------
// The lien figures (issue #345). Pinned against services/api/.../routes/
// liens.py and core/liens.py's `liens_json`: the per-claim row with every
// member known, the row with only the knowable members, and the per-asset
// block. Every money member is a STRING, two places.
// ---------------------------------------------------------------------------

/** The literal `liens_json` for a house behind a first and second mortgage,
 * plus a claim whose portions cannot be derived yet. */
const LIENS = {
  claims: [
    {
      claimId: 'claim-first',
      assetId: 'asset-house',
      lienPosition: 1,
      amount: '250000.00',
      collateralDescription: '12 Byron Court',
      collateralValue: '300000.00',
      seniorLiens: '0.00',
      securedAmount: '250000.00',
      unsecuredAmount: '0.00',
      unsecuredSource: 'derived',
    },
    {
      claimId: 'claim-second',
      assetId: 'asset-house',
      lienPosition: 2,
      amount: '80000.00',
      collateralDescription: '12 Byron Court',
      collateralValue: '300000.00',
      seniorLiens: '250000.00',
      securedAmount: '50000.00',
      unsecuredAmount: '30000.00',
      unsecuredSource: 'derived',
    },
    {
      claimId: 'claim-bare',
      amount: '1000.00',
      seniorLiens: '0.00',
      unsecuredSource: 'derived',
    },
  ],
  assets: [
    {
      assetId: 'asset-house',
      claimIds: ['claim-first', 'claim-second'],
      securedTotal: '330000.00',
    },
  ],
} as const;

describe('getCaseLiens', () => {
  test('GETs /v1/cases/{caseId}/liens and maps the whole body', async () => {
    const stub = stubFetch(() => jsonResponse(LIENS, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const liens = await client.getCaseLiens(ENTITY_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/liens`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');

    expect(liens).toEqual(LIENS);
  });

  test('a portion the server cannot derive is absent, never null or zero', async () => {
    const stub = stubFetch(() => jsonResponse(LIENS, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const liens = await client.getCaseLiens(ENTITY_CASE_ID);

    const bare = liens.claims[2];
    expect(bare).not.toHaveProperty('unsecuredAmount');
    expect(bare).not.toHaveProperty('securedAmount');
    expect(bare).not.toHaveProperty('assetId');
  });

  test('a manual override is reported by its source', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          claims: [
            {
              claimId: 'claim-manual',
              amount: '5000.00',
              seniorLiens: '0.00',
              securedAmount: '679.00',
              unsecuredAmount: '4321.00',
              unsecuredSource: 'manual',
            },
          ],
          assets: [],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const liens = await client.getCaseLiens(ENTITY_CASE_ID);

    expect(liens.claims[0]?.unsecuredSource).toBe('manual');
    expect(liens.claims[0]?.unsecuredAmount).toBe('4321.00');
  });

  test('rejects a figure sent as a JSON number rather than coercing it', async () => {
    // The same boundary the summary's totals hold: money on a filing never
    // passes through a double unnoticed.
    const stub = stubFetch(() =>
      jsonResponse(
        {
          claims: [],
          assets: [{ assetId: 'asset-house', claimIds: [], securedTotal: 330000 }],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseLiens(ENTITY_CASE_ID)).rejects.toThrow();
  });

  test('rejects an unknown unsecuredSource', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          claims: [{ claimId: 'c', seniorLiens: '0.00', unsecuredSource: 'guessed' }],
          assets: [],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseLiens(ENTITY_CASE_ID)).rejects.toThrow();
  });

  test('an unknown or foreign case is a 404, not a summary', async () => {
    const stub = stubFetch(() => jsonResponse({ error: 'case not found' }, 404));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseLiens(ENTITY_CASE_ID)).rejects.toBeInstanceOf(ApiException);
  });
});

// ---------------------------------------------------------------------------
// The Schedule C workbench (issue #346). Pinned against routes/
// exemption_analysis.py and api/schemas/exemption_analysis.py,
// and against insolvia_core.cases.EXEMPTION_SETS.
// ---------------------------------------------------------------------------

describe('getCaseExemptionAnalysis', () => {
  test('the election enum mirrors insolvia_core.cases.EXEMPTION_SETS, member for member', () => {
    expect(EXEMPTION_SETS).toEqual(['state_and_federal_nonbankruptcy', 'federal']);
  });

  /** The literal `ExemptionAnalysis` for a Florida house behind a first mortgage
   * with one $1,000 personal-property claim on it, the table cut to two
   * entries and one federal cap. Copied from the route, not inferred. */
  const ANALYSIS = {
    asOf: '2026-12-01',
    asOfSource: 'expected_filing_date',
    election: {
      stored: null,
      effective: 'state_and_federal_nonbankruptcy',
      state: 'FL',
      optedOut: true,
      optOutCitation: 'Fla. Stat. § 222.20',
      options: [
        {
          value: 'state_and_federal_nonbankruptcy',
          schemeId: 'fl',
          name: 'Florida exemptions (Fla. Const. art. X, § 4; Fla. Stat. ch. 222)',
        },
      ],
    },
    entries: [
      {
        entryId: 'fl-homestead',
        category: 'homestead',
        description: 'Homestead: residence of the owner or owner’s family — unlimited value',
        citation: 'Fla. Const. art. X, § 4(a)(1); Fla. Stat. §§ 222.01-222.02',
        unlimited: true,
        limit: null,
        perItemAmount: null,
        carryover: null,
        claimed: '0.00',
        available: null,
        notes: 'Value-unlimited but acreage-limited.',
      },
      {
        entryId: 'fl-personal-property',
        category: 'personal_property',
        description: 'Personal property of any kind',
        citation: 'Fla. Const. art. X, § 4(a)(2)',
        unlimited: false,
        limit: '1000.00',
        perItemAmount: null,
        carryover: null,
        claimed: '1000.00',
        available: '0.00',
        notes: '',
      },
    ],
    limits: [
      {
        limitId: 'us-homestead-1215-day-cap',
        citation: '11 U.S.C. § 522(p)',
        description:
          'Cap on the homestead interest a debtor may exempt in property acquired within 1,215 days before filing',
        amount: '214000.00',
      },
    ],
    lookbacks: {
      section522o: '2016-12-01',
      section522p: '2023-08-04',
      section522q: '2021-12-01',
      domicilePeriodStart: '2024-12-01',
    },
    assets: [
      {
        assetId: 'a-house',
        description: '12 Byron Court',
        category: 'real_property',
        currentValue: '300000.00',
        liens: '250000.00',
        netEquity: '50000.00',
        claimed: '1000.00',
        unexempt: '49000.00',
        homesteadCap: null,
        capApplied: false,
        claims: [
          {
            exemptionId: 'e-1',
            statuteCitation: 'Fla. Const. art. X, § 4(a)(2)',
            amount: '1000.00',
            claimsFullFmv: false,
            acquiredWithin1215Days: null,
            claimed: '1000.00',
            knownStatute: true,
          },
        ],
        suggestions: { 'fl-homestead': '49000.00', 'fl-personal-property': '0.00' },
      },
    ],
    warnings: [],
    problems: [],
  };

  test('GETs /v1/cases/{caseId}/exemption-analysis and maps the whole body', async () => {
    const stub = stubFetch(() => jsonResponse(ANALYSIS, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const analysis = await client.getCaseExemptionAnalysis(ENTITY_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/exemption-analysis`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');

    expect(analysis).toEqual(ANALYSIS);
  });

  test('an unlimited statute and an unvalued asset decode as null, never zero', async () => {
    const unvalued = {
      ...ANALYSIS,
      assets: [
        {
          ...ANALYSIS.assets[0],
          currentValue: null,
          netEquity: null,
          unexempt: null,
          claims: [],
          suggestions: {},
        },
      ],
    };
    const stub = stubFetch(() => jsonResponse(unvalued, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const analysis = await client.getCaseExemptionAnalysis(ENTITY_CASE_ID);

    expect(analysis.entries[0]?.limit).toBeNull();
    expect(analysis.entries[0]?.available).toBeNull();
    expect(analysis.assets[0]?.netEquity).toBeNull();
    expect(analysis.assets[0]?.suggestions).toEqual({});
  });

  test('a state that allows the election comes back with no effective scheme and a problem', async () => {
    const undecided = {
      ...ANALYSIS,
      election: {
        stored: null,
        effective: null,
        state: 'TX',
        optedOut: false,
        optOutCitation: null,
        options: [
          { value: 'state_and_federal_nonbankruptcy', schemeId: 'tx', name: 'Texas exemptions' },
          { value: 'federal', schemeId: 'us-522d', name: 'Federal bankruptcy exemptions' },
        ],
      },
      entries: [],
      problems: [
        'Choose the exemption scheme: TX lets the debtor claim the state scheme or the federal § 522(d) list (106C line 1).',
      ],
    };
    const stub = stubFetch(() => jsonResponse(undecided, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const analysis = await client.getCaseExemptionAnalysis(ENTITY_CASE_ID);

    expect(analysis.election.effective).toBeNull();
    expect(analysis.election.options.map((option) => option.value)).toEqual([
      'state_and_federal_nonbankruptcy',
      'federal',
    ]);
    expect(analysis.entries).toEqual([]);
    expect(analysis.problems).toHaveLength(1);
  });

  test('an election value outside the enum is a malformed response', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ ...ANALYSIS, election: { ...ANALYSIS.election, effective: 'best' } }, 200),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.getCaseExemptionAnalysis(ENTITY_CASE_ID)));

    expect(error.message).toContain('"election.effective"');
  });

  test('maps a 404 {"error","message"} body to a plain ApiException', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'case not found' }, 404),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiException(await rejection(client.getCaseExemptionAnalysis(ENTITY_CASE_ID)));

    expect(error.statusCode).toBe(404);
  });
});

describe('getCaseStandards', () => {
  // Copied from routes/standards.py's response shape, not inferred: a
  // jurisdiction the Local Standards launch set does not cover, so the local
  // figures are null while the National figures — which apply everywhere —
  // still resolve.
  const UNSUPPORTED_JURISDICTION = {
    asOf: '2026-09-04',
    state: 'ZZ',
    county: 'Nowhere County',
    householdSize: 1,
    jurisdictionSource:
      "Debtor 1's residence address, plus 0 dependent(s) recorded as living with the debtor",
    nationalStandards: {
      releaseId: 'ust/irs-national-standards@2026-07-15',
      allowance: '785.00',
      oopHealthcareUnder65: '55.00',
      oopHealthcare65AndOlder: '129.00',
    },
    localStandards: {
      releaseId: 'ust/irs-local-standards@2026-07-15',
      housingNonMortgage: null,
      housingMortgageRent: null,
      transportationPublicNational: '215.00',
      transportationOwnershipOneCar: '318.00',
      transportationOwnershipTwoCars: '618.00',
      transportationOperatingOneCar: null,
      transportationOperatingTwoCars: null,
    },
    problems: [
      "the local standards carry no housing table for 'ZZ' (launch states: FL, TX)",
      "no Census region is recorded for state 'ZZ'",
    ],
  };

  test('GETs /v1/cases/{caseId}/standards and maps the whole body', async () => {
    const stub = stubFetch(() => jsonResponse(UNSUPPORTED_JURISDICTION, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const standards = await client.getCaseStandards(ENTITY_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/standards`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');

    expect(standards).toEqual(UNSUPPORTED_JURISDICTION);
  });

  test('a figure the jurisdiction lookup could not resolve decodes as null, not zero', async () => {
    const stub = stubFetch(() => jsonResponse(UNSUPPORTED_JURISDICTION, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const standards = await client.getCaseStandards(ENTITY_CASE_ID);

    expect(standards.localStandards.housingNonMortgage).toBeNull();
    expect(standards.problems.length).toBeGreaterThan(0);
  });

  test('a case too early for the lookup has every jurisdiction field null', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...UNSUPPORTED_JURISDICTION,
          state: null,
          county: null,
          householdSize: null,
          jurisdictionSource: null,
          nationalStandards: {
            ...UNSUPPORTED_JURISDICTION.nationalStandards,
            allowance: null,
            oopHealthcareUnder65: null,
            oopHealthcare65AndOlder: null,
          },
          problems: ['the case has no Debtor 1 record yet'],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const standards = await client.getCaseStandards(ENTITY_CASE_ID);

    expect(standards.state).toBeNull();
    expect(standards.householdSize).toBeNull();
    expect(standards.nationalStandards.allowance).toBeNull();
    expect(standards.problems).toEqual(['the case has no Debtor 1 record yet']);
  });

  test('every resolved money figure stays a string', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...UNSUPPORTED_JURISDICTION,
          state: 'FL',
          county: 'Alachua County',
          localStandards: {
            ...UNSUPPORTED_JURISDICTION.localStandards,
            housingNonMortgage: '450.00',
            housingMortgageRent: '1495.00',
          },
          problems: [],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const standards = await client.getCaseStandards(ENTITY_CASE_ID);

    expect(standards.localStandards.housingNonMortgage).toBe('450.00');
    expect(typeof standards.localStandards.housingMortgageRent).toBe('string');
  });

  test('an unknown case is a 404, matching every other case-scoped read', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ error: 'NotFoundError', message: 'case not found' }, 404),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseStandards(ENTITY_CASE_ID)).rejects.toThrow(ApiException);
  });

  test('refuses without a token before ever calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(UNSUPPORTED_JURISDICTION, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => undefined,
    });

    await expect(client.getCaseStandards(ENTITY_CASE_ID)).rejects.toThrow(ApiUnauthorizedException);
    expect(stub.requests()).toHaveLength(0);
  });
});

describe('the Chapter 13 plan (issue #366)', () => {
  // Copied from `PlanCalculation` (api/schemas/plan.py) for the
  // calculator tests' case with a two-month plan — not inferred. Every money
  // figure and rate is a string on the wire; an unanswerable one is null.
  const CALCULATION = {
    planPresent: true,
    chapter: 13,
    commitmentPeriod: { months: 60, source: 'line 20b is more than or equal to line 20c' },
    funding: {
      termMonths: 2,
      termSource: 'plan.term_months',
      basePayment: '600.00',
      baseSource: 'plan.monthly_payment',
      schedule: [
        { month: 1, payment: '600.00' },
        { month: 2, payment: '600.00' },
      ],
      lumpSums: [],
      total: '1200.00',
    },
    trusteePercentage: '10.00',
    classes: [
      {
        key: 'trustee',
        label: "Trustee's fee",
        allowed: '120.00',
        principal: '120.00',
        interest: '0.00',
        payout: '120.00',
        unpaid: '0.00',
        firstMonth: 1,
        lastMonth: 2,
        rows: [
          {
            key: 'trustee',
            label: "Trustee's fee",
            claimId: null,
            treatment: null,
            allowed: '120.00',
            monthlyPayment: null,
            rate: '10.00',
            principal: '120.00',
            interest: '0.00',
            payout: '120.00',
            firstMonth: 1,
            lastMonth: 2,
            monthsPaid: 2,
            unpaid: '0.00',
            source: 'plan.trustee_percentage 10.00% of every receipt (28 U.S.C. § 586(e))',
          },
        ],
      },
      {
        key: 'secured',
        label: 'Secured claims and arrears',
        allowed: '9000.00',
        principal: '1080.00',
        interest: '0.00',
        payout: '1080.00',
        unpaid: '7920.00',
        firstMonth: 1,
        lastMonth: 2,
        rows: [
          {
            key: 'secured:claim-auto',
            label: 'Example Auto Finance — secured value',
            claimId: 'claim-auto',
            treatment: 'cramdown',
            allowed: '9000.00',
            monthlyPayment: '4500.00',
            rate: '0.00',
            principal: '1080.00',
            interest: '0.00',
            payout: '1080.00',
            firstMonth: 1,
            lastMonth: 2,
            monthsPaid: 2,
            unpaid: '7920.00',
            source:
              'plan.secured_treatments[t-auto].cramdown_value (§ 506(a), § 1325(a)(5)(B)), 0.00% a year; amortised over 2 months',
          },
        ],
      },
      {
        key: 'general_unsecured',
        label: 'General unsecured claims',
        allowed: '24000.00',
        principal: '0.00',
        interest: '0.00',
        payout: '0.00',
        unpaid: '24000.00',
        firstMonth: null,
        lastMonth: null,
        rows: [
          {
            key: 'unsecured',
            label: 'General unsecured claims, pro rata',
            claimId: null,
            treatment: 'pot',
            allowed: '24000.00',
            monthlyPayment: null,
            rate: null,
            principal: '0.00',
            interest: '0.00',
            payout: '0.00',
            firstMonth: null,
            lastMonth: null,
            monthsPaid: 0,
            unpaid: '24000.00',
            source: 'whatever remains, up to the full unsecured pool (a pot plan)',
          },
        ],
      },
    ],
    unsecured: {
      pool: [
        {
          claimId: 'claim-card',
          label: 'Example Card Bank',
          amount: '20000.00',
          source: 'claim claim-card: nonpriority unsecured amount',
        },
      ],
      poolTotal: '24000.00',
      target: '24000.00',
      targetSource: 'whatever remains, up to the full unsecured pool (a pot plan)',
      percentage: '0.00',
    },
    feasibility: {
      feasible: false,
      totalFunding: '1200.00',
      totalDistributed: '1200.00',
      surplus: '0.00',
      shortfall: '13920.00',
      reasons: ['Secured claims and arrears: $7,920.00 is still unpaid after month 2.'],
      scheduleJExcess: { amount: '700.00', source: 'Schedule J line 23c' },
      exceedsScheduleJ: false,
    },
    liquidation: {
      assets: [
        {
          assetId: 'asset-savings',
          description: 'asset-savings',
          value: '10000.00',
          liens: '0.00',
          exempt: '2000.00',
          unexempt: '8000.00',
        },
      ],
      propertyTotal: '269000.00',
      liensTotal: '209000.00',
      exemptionsTotal: '52000.00',
      unexemptTotal: '8000.00',
      trusteeCommission: '1550.00',
      trusteeCommissionRule:
        '11 U.S.C. § 326(a): 25% of the first $5,000, 10% of the next $45,000, 5% of the next $950,000, 3% above $1,000,000',
      otherCosts: '0.00',
      otherCostsSource: 'none typed',
      priorityTotal: '3000.00',
      available: '3450.00',
      pool: [
        {
          claimId: 'claim-auto',
          label: 'Example Auto Finance',
          amount: '3000.00',
          source: 'claim claim-auto: unsecured portion of a secured claim (derived)',
        },
      ],
      poolTotal: '24000.00',
      percentage: '14.38',
    },
    bestInterests: {
      planPercentage: '0.00',
      liquidationPercentage: '14.38',
      planUnsecuredValue: '0.00',
      presentValueRate: null,
      passes: false,
      rule: "11 U.S.C. § 1325(a)(4): unsecured creditors receive at least what a Chapter 7 liquidation would pay them, compared nominally — type a present-value rate to discount the plan's future payments",
    },
    warnings: [
      'The term (2 months) is shorter than the 60-month commitment period, which § 1325(b)(4)(B) allows only when unsecured claims are paid in full.',
    ],
    problems: [],
  };

  const NO_PLAN = {
    ...CALCULATION,
    planPresent: false,
    funding: {
      termMonths: 60,
      termSource: 'the applicable commitment period, B122C-1 line 21',
      basePayment: null,
      baseSource: null,
      schedule: [],
      lumpSums: [],
      total: '0.00',
    },
    trusteePercentage: null,
    classes: [CALCULATION.classes[2]],
    unsecured: { ...CALCULATION.unsecured, target: '24000.00' },
    feasibility: {
      ...CALCULATION.feasibility,
      feasible: null,
      reasons: [],
      scheduleJExcess: null,
      exceedsScheduleJ: null,
    },
    bestInterests: { ...CALCULATION.bestInterests, passes: null, planPercentage: null },
    problems: ['There is no plan yet: choose a monthly payment.'],
  };

  test('the plan enums mirror core/plans.py and the calculator', () => {
    expect(PLAN_PAYMENT_SOURCES).toEqual(['fixed', 'schedule_j_excess', 'disposable_income']);
    expect(SECURED_TREATMENTS).toEqual(['cure_and_maintain', 'cramdown', 'surrender']);
    expect(UNSECURED_TREATMENTS).toEqual(['pot', 'percentage', 'amount']);
    expect(PLAN_CLASSES).toEqual([
      'trustee',
      'ongoing_payments',
      'secured',
      'attorney_fees',
      'priority',
      'general_unsecured',
    ]);
  });

  test('GETs /v1/cases/{id}/plan-calculation and decodes every figure', async () => {
    const stub = stubFetch(() => jsonResponse(CALCULATION, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const calculation = await client.getCasePlanCalculation(ENTITY_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/plan-calculation`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');
    expect(calculation).toEqual(CALCULATION);
  });

  test('a case with no plan decodes its nulls and its problems', async () => {
    const stub = stubFetch(() => jsonResponse(NO_PLAN, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const calculation = await client.getCasePlanCalculation(ENTITY_CASE_ID);

    expect(calculation.planPresent).toBe(false);
    expect(calculation.feasibility.feasible).toBeNull();
    expect(calculation.feasibility.scheduleJExcess).toBeNull();
    expect(calculation.bestInterests.passes).toBeNull();
    expect(calculation.liquidation.percentage).toBe('14.38');
  });

  test('an unknown class key is a contract violation, not a cast', async () => {
    const stub = stubFetch(() =>
      jsonResponse({ ...CALCULATION, classes: [{ ...CALCULATION.classes[0], key: 'bonus' }] }, 200),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCasePlanCalculation(ENTITY_CASE_ID)).rejects.toThrow();
  });

  test('POSTs scenarios with absent members omitted, and decodes them in order', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          scenarios: [
            { label: '$600 a month', calculation: CALCULATION },
            { label: null, calculation: NO_PLAN },
          ],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const scenarios = await client.calculatePlanScenarios(ENTITY_CASE_ID, [
      {
        label: '$600 a month',
        plan: {
          term_months: 2,
          monthly_payment: '600',
          unsecured_percentage: undefined,
          secured_treatments: [{ id: 't-auto', claim_id: 'claim-auto', treatment: 'cramdown' }],
        },
      },
      { plan: {} },
    ]);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/plan-calculation`);
    expect(seen.headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(seen.body)).toEqual({
      scenarios: [
        {
          label: '$600 a month',
          plan: {
            term_months: 2,
            monthly_payment: '600',
            secured_treatments: [{ id: 't-auto', claim_id: 'claim-auto', treatment: 'cramdown' }],
          },
        },
        { plan: {} },
      ],
    });
    expect(scenarios.map((s) => s.label)).toEqual(['$600 a month', null]);
    expect(scenarios[0]?.calculation).toEqual(CALCULATION);
  });

  test("a malformed scenario's 400 names its path", async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          error: 'ValidationError',
          fields: {
            'scenarios[0].plan.term_months':
              'A plan runs 1 to 60 months — § 1322(d) caps it at five years.',
          },
        },
        400,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const error = asApiValidationException(
      await rejection(
        client.calculatePlanScenarios(ENTITY_CASE_ID, [{ plan: { term_months: 84 } }]),
      ),
    );

    expect(Object.keys(error.fields)).toEqual(['scenarios[0].plan.term_months']);
  });
});

describe('getCaseMeansTest', () => {
  // Copied from `MeansTest` (api/schemas/means_test.py) for the
  // projection tests' reference case, entries trimmed to one per line —
  // not inferred. Every money figure is a string on the wire.
  const REFERENCE_TRACE = {
    asOf: '2026-08-01',
    asOfSource: 'case.created_at',
    chapter: 7,
    releaseIds: {
      'ust/census-median-family-income': 'ust/census-median-family-income@2026-04-01',
      'ust/irs-national-standards': 'ust/irs-national-standards@2026-07-15',
      'ust/irs-local-standards': 'ust/irs-local-standards@2026-07-15',
      'ust/ch13-admin-multipliers': 'ust/ch13-admin-multipliers@2026-07-15',
      'code/dollar-amounts': 'code/dollar-amounts@2025-04-01',
    },
    jurisdiction: { state: 'FL', county: 'Hillsborough', district: 'Middle District of Florida' },
    maritalFilingStatus: {
      value: 'married_filing_jointly',
      source: "the case's debtor_2 record",
    },
    household: {
      peopleUnder65: 3,
      people65OrOlder: 0,
      medianHouseholdSize: {
        value: 3,
        source: 'entered (means_test_input.people_under_65 + people_65_or_older)',
      },
      irsFamilySize: {
        value: 3,
        source: 'entered (means_test_input.people_under_65 + people_65_or_older)',
      },
      irsHousingFamilySize: {
        value: 3,
        source: 'entered (means_test_input.people_under_65 + people_65_or_older)',
      },
      childrenUnder18: 1,
    },
    exemptions: {
      nonConsumerDebts: false,
      disabledVeteran: false,
      reservistNationalGuard: false,
      applied: null,
      rule: null,
      available: ['non_consumer_debts', 'disabled_veteran', 'reservist_national_guard'],
    },
    cmi: {
      window: {
        filingDate: '2026-08-01',
        start: '2026-02-01',
        end: '2026-07-31',
        months: ['2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07'],
      },
      columns: [
        {
          column: 'A',
          lines: [
            {
              category: 'wages',
              label: 'Gross wages, salary, tips, bonuses, overtime, commissions',
              totalReceived: '44400.00',
              monthlyAverage: '7400.00',
              citation: '',
              note: '',
              entries: [
                {
                  receivedOn: '2026-02-27',
                  amount: '7400.00',
                  description: 'paycheck (gross) — Menabrea Machines Inc',
                },
              ],
            },
          ],
          excluded: [],
          monthlyTotal: '7400.00',
        },
        {
          column: 'B',
          lines: [
            {
              category: 'unemployment',
              label: 'Unemployment compensation',
              totalReceived: '7800.00',
              monthlyAverage: '1300.00',
              citation: '',
              note: '',
              entries: [
                {
                  receivedOn: '2026-02-10',
                  amount: '1300.00',
                  description: 'Unemployment compensation — Florida Reemployment Assistance',
                },
              ],
            },
          ],
          excluded: [
            {
              category: 'social_security_act_benefit',
              label: 'Benefits received under the Social Security Act',
              totalReceived: '900.00',
              monthlyAverage: '150.00',
              citation: '11 U.S.C. § 101(10A)(B)(ii)',
              note: 'recorded and excluded from current monthly income',
              entries: [
                {
                  receivedOn: '2026-05-20',
                  amount: '900.00',
                  description:
                    'Benefits received under the Social Security Act — Social Security Administration',
                },
              ],
            },
          ],
          monthlyTotal: '1300.00',
        },
      ],
      combinedMonthlyTotal: '8700.00',
      annualized: '104400.00',
      gaps: [],
      problems: [],
    },
    debt: { priorityTotal: '3200.00', nonpriorityUnsecuredTotal: '23250.00' },
    comparison: {
      state: 'FL',
      householdSize: 3,
      monthlyCmi: '8700.00',
      annualizedCmi: '104400.00',
      annualMedian: '97540.00',
      aboveMedian: true,
      source:
        'Census median family income, FL household of 3 — ust/census-median-family-income@2026-04-01',
    },
    outcome: 'no_presumption',
    determinedBy: 'threshold_floor',
    lines: [
      {
        form: '122A-2',
        line: '1',
        label: 'Total current monthly income',
        amount: '8700.00',
        source: 'Form 122A-1 line 11 — the § 101(10A) derivation (core/cmi.py)',
      },
      {
        form: '122A-2',
        line: '6',
        label: 'Food, clothing, and other items',
        amount: '1857.00',
        source: 'IRS National Standards, household of 3 — ust/irs-national-standards@2026-07-15',
      },
      {
        form: '122A-2',
        line: '39d',
        label: 'Total over 60 months',
        amount: '-23359.80',
        source: 'line 39c x 60',
      },
    ],
    chapter13: null,
    problems: [],
  };

  // The same family filing under Chapter 13 (issue #365), copied from
  // `MeansTest` for the projection tests' Chapter 13 reference case:
  // B122C-1's Part 2-3 lines, B122C-2's line 45, and the verdict block.
  const CHAPTER_13_TRACE = {
    ...REFERENCE_TRACE,
    chapter: 13,
    outcome: 'above_median',
    determinedBy: 'median',
    lines: [
      {
        form: '122C-1',
        line: '14',
        label: 'Current monthly income',
        amount: '8700.00',
        source: 'line 12 minus line 13',
      },
      {
        form: '122C-1',
        line: '21',
        label: 'Applicable commitment period (months)',
        amount: '60.00',
        source:
          'line 20b is more than or equal to line 20c: the commitment period is 5 years — 11 U.S.C. § 1325(b)(4)(A)(ii)',
      },
      {
        form: '122C-2',
        line: '45',
        label: 'Monthly disposable income under 11 U.S.C. § 1325(b)(2)',
        amount: '-1079.33',
        source: 'line 39 minus line 44',
      },
    ],
    chapter13: {
      commitmentPeriodMonths: 60,
      commitmentSource:
        'line 20b is more than or equal to line 20c: the commitment period is 5 years — 11 U.S.C. § 1325(b)(4)(A)(ii)',
      commitmentMaritalAdjustment: '0.00',
      commitmentMonthlyIncome: '8700.00',
      commitmentAnnualizedIncome: '104400.00',
      commitmentAnnualMedian: '97540.00',
      disposableIncomeRequired: true,
      monthlyDisposableIncome: '-1079.33',
    },
  };

  // A bare case: the engine refused, the derivation and window still landed.
  const UNDETERMINED_TRACE = {
    ...REFERENCE_TRACE,
    household: {
      peopleUnder65: null,
      people65OrOlder: null,
      medianHouseholdSize: { value: null, source: null },
      irsFamilySize: { value: null, source: null },
      irsHousingFamilySize: { value: null, source: null },
      childrenUnder18: 0,
    },
    maritalFilingStatus: {
      value: 'not_married',
      source: "the case's debtor records (no spouse recorded)",
    },
    cmi: { ...REFERENCE_TRACE.cmi, columns: [], combinedMonthlyTotal: '0.00', annualized: '0.00' },
    comparison: null,
    outcome: 'undetermined',
    determinedBy: null,
    lines: [],
    problems: [
      'the household composition (people under 65 / 65 and older) has not been entered — ' +
        "line 5's deductions and the median comparison both need it",
    ],
  };

  test('GETs /v1/cases/{caseId}/means-test and maps the whole trace', async () => {
    const stub = stubFetch(() => jsonResponse(REFERENCE_TRACE, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const trace = await client.getCaseMeansTest(ENTITY_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${ENTITY_CASE_ID}/means-test`);
    expect(seen.headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');

    expect(trace).toEqual(REFERENCE_TRACE);
  });

  test('a case too early to answer decodes with a null comparison and its problems', async () => {
    const stub = stubFetch(() => jsonResponse(UNDETERMINED_TRACE, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const trace = await client.getCaseMeansTest(ENTITY_CASE_ID);

    expect(trace.outcome).toBe('undetermined');
    expect(trace.comparison).toBeNull();
    expect(trace.determinedBy).toBeNull();
    expect(trace.household.medianHouseholdSize).toEqual({ value: null, source: null });
    expect(trace.problems).toHaveLength(1);
  });

  test('an exempt debtor decodes the exemption that ended the test', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...REFERENCE_TRACE,
          exemptions: {
            ...REFERENCE_TRACE.exemptions,
            reservistNationalGuard: true,
            applied: 'reservist_national_guard',
            rule: 'reservist or National Guard member called to active duty after September 11, 2001 — 11 U.S.C. § 707(b)(2)(D)(ii); Form 122A-1Supp Part 2',
          },
          outcome: 'exempt',
          determinedBy: 'reservist_national_guard',
          lines: [],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const trace = await client.getCaseMeansTest(ENTITY_CASE_ID);

    expect(trace.outcome).toBe('exempt');
    expect(trace.exemptions.applied).toBe('reservist_national_guard');
    expect(trace.lines).toEqual([]);
  });

  test('a business line carries its gross and expense averages, others omit them', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...REFERENCE_TRACE,
          cmi: {
            ...REFERENCE_TRACE.cmi,
            columns: [
              {
                column: 'A',
                lines: [
                  {
                    category: 'business',
                    label: 'Net income from operating a business, profession, or farm',
                    totalReceived: '1800.00',
                    monthlyAverage: '300.00',
                    citation: '',
                    note: 'gross receipts 3000.00 less ordinary and necessary operating expenses 1200.00',
                    entries: [],
                    grossMonthlyAverage: '500.00',
                    expensesMonthlyAverage: '200.00',
                  },
                ],
                excluded: [],
                monthlyTotal: '300.00',
              },
            ],
          },
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const trace = await client.getCaseMeansTest(ENTITY_CASE_ID);

    const business = trace.cmi.columns[0]?.lines[0];
    expect(business?.grossMonthlyAverage).toBe('500.00');
    expect(business?.expensesMonthlyAverage).toBe('200.00');
    expect(REFERENCE_TRACE.cmi.columns[0]?.lines[0]).not.toHaveProperty('grossMonthlyAverage');
  });

  test('rejects an amount sent as a JSON number rather than coercing it', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...REFERENCE_TRACE,
          lines: [{ line: '1', label: 'Total current monthly income', amount: 8700, source: 'x' }],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseMeansTest(ENTITY_CASE_ID)).rejects.toThrow();
  });

  test('rejects an outcome the client does not know', async () => {
    const stub = stubFetch(() => jsonResponse({ ...REFERENCE_TRACE, outcome: 'maybe' }, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseMeansTest(ENTITY_CASE_ID)).rejects.toThrow();
  });

  test('a Chapter 13 trace decodes the commitment period and disposable income', async () => {
    const stub = stubFetch(() => jsonResponse(CHAPTER_13_TRACE, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const trace = await client.getCaseMeansTest(ENTITY_CASE_ID);

    expect(trace).toEqual(CHAPTER_13_TRACE);
    expect(trace.chapter).toBe(13);
    expect(trace.outcome).toBe('above_median');
    expect(trace.chapter13?.commitmentPeriodMonths).toBe(60);
    expect(trace.chapter13?.monthlyDisposableIncome).toBe('-1079.33');
    expect(trace.lines.map((line) => line.form)).toEqual(['122C-1', '122C-1', '122C-2']);
  });

  test('a below-median Chapter 13 trace carries a null disposable income', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...CHAPTER_13_TRACE,
          outcome: 'below_median',
          lines: CHAPTER_13_TRACE.lines.filter((line) => line.form === '122C-1'),
          chapter13: {
            ...CHAPTER_13_TRACE.chapter13,
            commitmentPeriodMonths: 36,
            disposableIncomeRequired: false,
            monthlyDisposableIncome: null,
          },
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    const trace = await client.getCaseMeansTest(ENTITY_CASE_ID);

    expect(trace.chapter13?.commitmentPeriodMonths).toBe(36);
    expect(trace.chapter13?.disposableIncomeRequired).toBe(false);
    expect(trace.chapter13?.monthlyDisposableIncome).toBeNull();
  });

  test('rejects a line naming a form the client does not know', async () => {
    const stub = stubFetch(() =>
      jsonResponse(
        {
          ...REFERENCE_TRACE,
          lines: [{ ...REFERENCE_TRACE.lines[0], form: '122B' }],
        },
        200,
      ),
    );
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseMeansTest(ENTITY_CASE_ID)).rejects.toThrow();
  });

  test('an unknown or foreign case is a 404, not a trace', async () => {
    const stub = stubFetch(() => jsonResponse({ error: 'case not found' }, 404));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });

    await expect(client.getCaseMeansTest(ENTITY_CASE_ID)).rejects.toThrow(ApiException);
  });

  test('refuses without a token before ever calling fetch', async () => {
    const stub = stubFetch(() => jsonResponse(REFERENCE_TRACE, 200));
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => undefined,
    });

    await expect(client.getCaseMeansTest(ENTITY_CASE_ID)).rejects.toThrow(ApiUnauthorizedException);
    expect(stub.requests()).toHaveLength(0);
  });
});

describe('the means-test input enums (issue #349)', () => {
  test('mirror insolvia_core.means_test_inputs member for member', () => {
    expect(MARITAL_FILING_STATUSES).toEqual([
      'not_married',
      'married_filing_jointly',
      'married_not_filing_same_household',
      'married_not_filing_separated',
    ]);
    expect(SECURED_PAYMENT_BUCKETS).toEqual(['home', 'vehicle_1', 'vehicle_2', 'other']);
    expect(INCOME_LINE_CATEGORIES).toEqual([
      'wages',
      ...OTHER_INCOME_CATEGORIES,
      ...EXCLUDED_INCOME_CATEGORIES,
      'unemployment_as_ssa',
    ]);
    expect(PRESUMPTION_EXEMPTIONS).toEqual([
      'non_consumer_debts',
      'disabled_veteran',
      'reservist_national_guard',
    ]);
    // core/means_test.py's FORM_122A2 / FORM_122C1 / FORM_122C2 and the
    // outcomes of both chapters' branches (issue #365).
    expect(MEANS_TEST_FORMS).toEqual(['122A-2', '122C-1', '122C-2']);
    expect(MEANS_TEST_OUTCOMES).toEqual([
      'below_median',
      'above_median',
      'no_presumption',
      'presumption_of_abuse',
      'exempt',
      'undetermined',
    ]);
  });
});

// ---------------------------------------------------------------------------
// Events, the calendar and the ICS feed (issue 14.6 / #358). Snake_case on the
// wire, like every case-domain body — the shapes are copied from
// services/api/src/insolvia_api/api/schemas/events.py's `Event` and the two
// route modules that serve them.
// ---------------------------------------------------------------------------

describe('the event, calendar and feed endpoints', () => {
  const CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const EVENT_ID = 'e0e00000-0000-4000-8000-00000000e0e0';
  const HAND_MADE_JSON = {
    id: EVENT_ID,
    case_id: CASE_ID,
    title: 'Hearing on the motion',
    start: '2026-03-02',
    end: '2026-03-02',
    all_day: true,
    location: 'Courtroom 4',
    attendees: [SUBJECT],
    generated: false,
    dismissed: false,
    created_by: SUBJECT,
    created_at: '2026-02-01T09:15:00.123456Z',
    updated_at: '2026-02-01T09:15:00.123456Z',
  };
  const GENERATED_JSON = {
    id: 'd0d00000-0000-4000-8000-00000000d0d0',
    case_id: CASE_ID,
    title: 'Schedules, statements and other documents due',
    description: 'Rule 1007(c)(1): ...',
    start: '2026-03-16',
    end: '2026-03-16',
    all_day: true,
    attendees: [],
    generated: true,
    rule_id: 'frbp-1007c1-schedules',
    rule_citation: 'Fed. R. Bankr. P. 1007(c)(1)',
    dismissed: true,
    created_by: SUBJECT,
    created_at: '2026-03-02T09:15:00.123456Z',
    updated_at: '2026-03-03T09:15:00.123456Z',
  };

  function client(respond: () => Response) {
    const stub = stubFetch(respond);
    return {
      stub,
      client: new InsolviaApiClient(BASE_URL, {
        fetch: stub.fetch,
        accessToken: () => ACCESS_TOKEN,
      }),
    };
  }

  test('GETs /v1/cases/{id}/events and maps hand-made and generated events alike', async () => {
    const { stub, client: api } = client(() =>
      jsonResponse({ events: [HAND_MADE_JSON, GENERATED_JSON] }, 200),
    );

    const events = await api.listCaseEvents(CASE_ID);

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/events`);
    expect(stub.lastRequest().method).toBe('GET');
    expect(stub.lastRequest().headers.get('authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ id: EVENT_ID, generated: false, location: 'Courtroom 4' });
    expect(events[0]?.rule_id).toBeUndefined();
    expect(events[1]).toMatchObject({
      generated: true,
      dismissed: true,
      rule_id: 'frbp-1007c1-schedules',
      rule_citation: 'Fed. R. Bankr. P. 1007(c)(1)',
    });
  });

  test('POSTs a draft with only the supplied keys, snake_case, and maps the 201', async () => {
    const { stub, client: api } = client(() => jsonResponse(HAND_MADE_JSON, 201));

    const created = await api.addCaseEvent(CASE_ID, {
      title: 'Hearing on the motion',
      start: '2026-03-02',
      location: 'Courtroom 4',
      attendees: [SUBJECT],
    });

    expect(stub.lastRequest().method).toBe('POST');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/events`);
    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      title: 'Hearing on the motion',
      start: '2026-03-02',
      location: 'Courtroom 4',
      attendees: [SUBJECT],
    });
    expect(created.id).toBe(EVENT_ID);
  });

  test('PUTs a whole replacement, PATCHes a dismissal, and DELETEs', async () => {
    const put = client(() => jsonResponse(HAND_MADE_JSON, 200));
    await put.client.updateCaseEvent(CASE_ID, EVENT_ID, {
      title: 'Moved',
      start: '2026-03-03T19:00:00Z',
      all_day: false,
    });
    expect(put.stub.lastRequest().method).toBe('PUT');
    expect(put.stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/events/${EVENT_ID}`);
    expect(JSON.parse(put.stub.lastRequest().body)).toEqual({
      title: 'Moved',
      start: '2026-03-03T19:00:00Z',
      all_day: false,
    });

    const patch = client(() => jsonResponse({ ...GENERATED_JSON, dismissed: true }, 200));
    const dismissed = await patch.client.dismissCaseEvent(CASE_ID, GENERATED_JSON.id, true);
    expect(patch.stub.lastRequest().method).toBe('PATCH');
    expect(JSON.parse(patch.stub.lastRequest().body)).toEqual({ dismissed: true });
    expect(dismissed.dismissed).toBe(true);

    const del = client(() => new Response(null, { status: 204 }));
    await expect(del.client.removeCaseEvent(CASE_ID, EVENT_ID)).resolves.toBeUndefined();
    expect(del.stub.lastRequest().method).toBe('DELETE');
  });

  test('a generated deadline refused on PUT surfaces as a plain 400 ApiException', async () => {
    const { client: api } = client(() =>
      jsonResponse(
        { error: 'ValidationError', message: 'a generated deadline cannot be edited' },
        400,
      ),
    );
    const error = await api
      .updateCaseEvent(CASE_ID, GENERATED_JSON.id, { title: 'x', start: '2026-01-01' })
      .catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(ApiException);
    expect(error).not.toBeInstanceOf(ApiValidationException);
    expect((error as ApiException).statusCode).toBe(400);
  });

  test('the firm-scoped routes hit /v1/firm/events with no firm id anywhere', async () => {
    const firmEvent = { ...HAND_MADE_JSON, case_id: undefined, title: 'Office closed' };
    delete (firmEvent as Record<string, unknown>).case_id;
    const list = client(() => jsonResponse({ events: [firmEvent] }, 200));
    const events = await list.client.listFirmEvents();
    expect(list.stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/events`);
    expect(events[0]?.case_id).toBeUndefined();

    const add = client(() => jsonResponse(firmEvent, 201));
    await add.client.addFirmEvent({ title: 'Office closed', start: '2026-07-03' });
    expect(add.stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/events`);

    const update = client(() => jsonResponse(firmEvent, 200));
    await update.client.updateFirmEvent(EVENT_ID, { title: 'Office closed', start: '2026-07-03' });
    expect(update.stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/events/${EVENT_ID}`);

    const dismiss = client(() => jsonResponse(firmEvent, 200));
    await dismiss.client.dismissFirmEvent(EVENT_ID, false);
    expect(dismiss.stub.lastRequest().method).toBe('PATCH');

    const remove = client(() => new Response(null, { status: 204 }));
    await remove.client.removeFirmEvent(EVENT_ID);
    expect(remove.stub.lastRequest().url).toBe(`${BASE_URL}/v1/firm/events/${EVENT_ID}`);
  });

  test('GETs /v1/calendar with the window and the optional narrowings', async () => {
    const { stub, client: api } = client(() =>
      jsonResponse({ from: '2026-03-01', to: '2026-03-31', events: [GENERATED_JSON] }, 200),
    );

    const window = await api.getCalendar({
      from: '2026-03-01',
      to: '2026-03-31',
      attendee: 'me',
      caseId: CASE_ID,
    });

    expect(stub.lastRequest().url).toBe(
      `${BASE_URL}/v1/calendar?from=2026-03-01&to=2026-03-31&attendee=me&case_id=${CASE_ID}`,
    );
    expect(window.from).toBe('2026-03-01');
    expect(window.events[0]?.rule_id).toBe('frbp-1007c1-schedules');

    const bare = client(() =>
      jsonResponse({ from: '2026-03-01', to: '2026-03-31', events: [] }, 200),
    );
    await bare.client.getCalendar({ from: '2026-03-01', to: '2026-03-31' });
    expect(bare.stub.lastRequest().url).toBe(
      `${BASE_URL}/v1/calendar?from=2026-03-01&to=2026-03-31`,
    );
  });

  test('mints the feed token and builds the absolute feed URL; revokes with DELETE', async () => {
    const token = `${SUBJECT}.not-a-real-secret`;
    const { stub, client: api } = client(() =>
      jsonResponse({ token, feedPath: `/v1/me/calendar.ics?token=${token}` }, 201),
    );

    const minted = await api.mintCalendarToken();

    expect(stub.lastRequest().method).toBe('POST');
    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/calendar-token`);
    expect(minted.token).toBe(token);
    expect(minted.feedUrl).toBe(`${BASE_URL}/v1/me/calendar.ics?token=${token}`);

    const revoke = client(() => new Response(null, { status: 204 }));
    await expect(revoke.client.revokeCalendarToken()).resolves.toBeUndefined();
    expect(revoke.stub.lastRequest().method).toBe('DELETE');
    expect(revoke.stub.lastRequest().url).toBe(`${BASE_URL}/v1/me/calendar-token`);
  });

  test('the `events` feature is part of the permission map, hidden when the server omits it', async () => {
    const { client: api } = client(() =>
      jsonResponse(
        {
          subject: SUBJECT,
          username: USERNAME,
          clientId: CLIENT_ID,
          scopes: [],
          expiresAt: null,
          firm: {
            id: 'f18a0000-0000-4000-8000-00000000f18a',
            name: 'Example & Partners',
            role: 'attorney',
            firstName: 'A',
            lastName: 'B',
            displayName: 'A B',
            isAdmin: false,
            accessAllCases: false,
            defaultChapter: null,
            defaultCourt: null,
            defaultDivision: null,
            letterhead: null,
            signatureBlock: null,
            permissions: { cases: 'add_edit', events: 'view_only' },
          },
        },
        200,
      ),
    );
    const me = await api.me();
    expect(me.firm?.permissions.events).toBe('view_only');
    expect(me.firm?.permissions.creditor_library).toBe('hidden');
  });
});

// ---------------------------------------------------------------------------
// The client portal (ADR 0023). The FIRM side takes a staff token; the CLIENT
// side (`getPortalMe`) takes a portal session's token — the server refuses
// each on the other's routes, so these tests pin only the wire contract.
// Bodies are copied from api/routes/portal*.py and core/portal_access.py.
// ---------------------------------------------------------------------------

describe('the client portal endpoints', () => {
  const CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';
  const CLIENT_SUBJECT = 'c1c10000-0000-4000-8000-0000000000a1';
  const FIRM_CLIENT_ID = 'f1c10000-0000-4000-8000-0000000000c1';
  // Copied from core/portal_access.access_json.
  const ACCESS = {
    subject: CLIENT_SUBJECT,
    email: 'pat@example.test',
    status: 'invited',
    invitedBy: SUBJECT,
    createdAt: '2026-09-26T10:00:00.000000Z',
    updatedAt: '2026-09-26T10:00:00.000000Z',
  };
  const CLIENT_PORTAL = { clientId: FIRM_CLIENT_ID, portal: ACCESS };

  function portalClient(respond: () => Response) {
    const stub = stubFetch(respond);
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    return { stub, client };
  }

  test('POSTs an invitation for the client record, with no body', async () => {
    const { stub, client } = portalClient(() => jsonResponse(CLIENT_PORTAL, 201));

    const invited = await client.invitePortalClient(FIRM_CLIENT_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/clients/${FIRM_CLIENT_ID}/portal/invitation`);
    expect(seen.headers.get('Authorization')).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(seen.body).toBe('');
    expect(invited).toEqual(CLIENT_PORTAL);
  });

  test('a client with live access already is a 409 the caller can show', async () => {
    const { client } = portalClient(() =>
      jsonResponse({ error: 'ConflictError', message: 'this client already has access' }, 409),
    );

    const error = await rejection(client.invitePortalClient(FIRM_CLIENT_ID));

    expect((error as ApiException).statusCode).toBe(409);
  });

  test('lists each debtor of a case with its client and login', async () => {
    const row = {
      filingRole: 'debtor_1',
      clientId: FIRM_CLIENT_ID,
      portal: ACCESS,
      hidden: false,
      sharedLogin: false,
    };
    const { stub, client } = portalClient(() => jsonResponse({ clients: [row] }, 200));

    const clients = await client.listPortalClients(CASE_ID);

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/portal/clients`);
    expect(clients).toEqual([row]);
  });

  test('resends with a POST on the client record', async () => {
    const { stub, client } = portalClient(() => jsonResponse(CLIENT_PORTAL, 200));

    await expect(client.resendPortalInvitation(FIRM_CLIENT_ID)).resolves.toEqual(CLIENT_PORTAL);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/clients/${FIRM_CLIENT_ID}/portal/resend`);
  });

  test('revokes with a POST and maps the revoked login', async () => {
    const { stub, client } = portalClient(() =>
      jsonResponse({ ...CLIENT_PORTAL, portal: { ...ACCESS, status: 'revoked' } }, 200),
    );

    const revoked = await client.revokePortalClient('client/with slash');

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/clients/client%2Fwith%20slash/portal/revoke`);
    expect(revoked.portal?.status).toBe('revoked');
  });

  test("reads the client's login, null before the first invitation", async () => {
    const { stub, client } = portalClient(() =>
      jsonResponse({ clientId: FIRM_CLIENT_ID, portal: null }, 200),
    );

    const read = await client.getClientPortal(FIRM_CLIENT_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/clients/${FIRM_CLIENT_ID}/portal`);
    expect(read.portal).toBeNull();
  });

  test('hides a case from a client with a PUT of a boolean', async () => {
    const { stub, client } = portalClient(() =>
      jsonResponse({ clientId: FIRM_CLIENT_ID, hidden: true }, 200),
    );

    await client.setPortalCaseHidden(CASE_ID, FIRM_CLIENT_ID, true);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/portal/clients/${FIRM_CLIENT_ID}`);
    expect(JSON.parse(seen.body)).toEqual({ hidden: true });
  });

  test('shares a login with a PUT naming the client, and a refusal is a 409', async () => {
    const { stub, client } = portalClient(() =>
      jsonResponse({ clientId: FIRM_CLIENT_ID, sharedLogin: true }, 200),
    );

    await client.sharePortalLogin(CASE_ID, FIRM_CLIENT_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/portal/shared-login`);
    expect(JSON.parse(seen.body)).toEqual({ clientId: FIRM_CLIENT_ID });

    const { client: refusing } = portalClient(() =>
      jsonResponse({ error: 'ConflictError', message: 'the other debtor has access' }, 409),
    );
    const error = await rejection(refusing.sharePortalLogin(CASE_ID, FIRM_CLIENT_ID));
    expect((error as ApiException).statusCode).toBe(409);
  });

  test('ends a shared login with a DELETE', async () => {
    const { stub, client } = portalClient(() => new Response(null, { status: 204 }));

    await client.unsharePortalLogin(CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('DELETE');
    expect(seen.url).toBe(`${BASE_URL}/v1/cases/${CASE_ID}/portal/shared-login`);
  });

  // Copied from api/routes/portal.py.
  const PORTAL_ME = {
    subject: CLIENT_SUBJECT,
    displayName: 'Pat Example',
    firm: { name: 'Example & Partners' },
  };

  test('reads the portal identity, which names no case', async () => {
    const { stub, client } = portalClient(() => jsonResponse(PORTAL_ME, 200));

    const me = await client.getPortalMe();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/portal/me`);
    expect(me).toEqual(PORTAL_ME);
  });

  const PORTAL_CASE = {
    id: CASE_ID,
    roles: ['debtor_1', 'debtor_2'],
    status: { chapter: 13, stage: 'ready_to_file' },
  };

  test('lists the client’s cases, each with its roles and public status', async () => {
    const { stub, client } = portalClient(() => jsonResponse({ cases: [PORTAL_CASE] }, 200));

    const cases = await client.listPortalCases();

    expect(stub.lastRequest().url).toBe(`${BASE_URL}/v1/portal/cases`);
    expect(cases).toEqual([PORTAL_CASE]);
  });

  test.each([
    ['an unknown chapter', { ...PORTAL_CASE, status: { chapter: 9, stage: 'intake' } }],
    ['an unknown stage', { ...PORTAL_CASE, status: { chapter: 7, stage: 'shredded' } }],
  ])('refuses a portal case with %s', async (_label, body) => {
    const { client } = portalClient(() => jsonResponse({ cases: [body] }, 200));

    await expect(client.listPortalCases()).rejects.toThrow();
  });

  test('a signed-in person with no live access is a 403', async () => {
    const { client } = portalClient(() =>
      jsonResponse(
        {
          error: 'Forbidden',
          message: 'you do not have access to a case through the client portal',
        },
        403,
      ),
    );

    const error = await rejection(client.getPortalMe());

    expect(error).toBeInstanceOf(ApiException);
    expect(error).not.toBeInstanceOf(ApiUnauthorizedException);
    expect((error as ApiException).statusCode).toBe(403);
  });

  test('a staff token on the portal is a 401', async () => {
    const { client } = portalClient(() =>
      jsonResponse({ error: 'Unauthorized', message: 'authentication required' }, 401),
    );

    const error = await rejection(client.getPortalMe());

    expect(error).toBeInstanceOf(ApiUnauthorizedException);
  });
});

const PORTAL_CASE_ID = 'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b';

describe('the client questionnaire (ADR 0023 PR 3)', () => {
  function apiClient(respond: () => Response) {
    const stub = stubFetch(respond);
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    return { stub, client };
  }

  // Copied from core/questionnaire.py::questionnaire_json, for a firm that
  // switched `property` off and wrote its own instructions for it.
  const FIRM_QUESTIONNAIRE = {
    isDefault: false,
    updatedAt: '2026-10-02T12:00:00.000000Z',
    updatedBy: SUBJECT,
    sections: [
      {
        id: 'personal_information',
        title: 'Personal information',
        covers:
          'The voluntary petition: names, addresses, contact details, household and prior filings.',
        switchable: false,
        enabled: true,
        instructions: null,
        defaultInstructions:
          'Tell us who you are and where you live. Use your full legal name as it appears on your identification, and list any other names you have used in the last eight years.',
      },
      {
        id: 'property',
        title: 'Property',
        covers:
          'Schedule A/B and the exemptions on Schedule C: real estate, vehicles, accounts, household goods and other assets.',
        switchable: true,
        enabled: false,
        instructions: 'We will go through your property with you at the office.',
        defaultInstructions:
          'List everything you own or have an interest in, wherever it is: your home, vehicles, bank accounts, retirement accounts, household goods and anything else of value. An estimate of what each is worth today is enough.',
      },
    ],
  };

  test('mirrors the server catalogue ids, in order', () => {
    expect(QUESTIONNAIRE_SECTION_IDS).toEqual([
      'personal_information',
      'property',
      'debts',
      'income',
      'expenses',
      'other',
    ]);
  });

  test('GETs the firm questionnaire and maps every section', async () => {
    const { stub, client } = apiClient(() => jsonResponse(FIRM_QUESTIONNAIRE, 200));

    const questionnaire = await client.getFirmQuestionnaire();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/questionnaire`);
    expect(questionnaire).toEqual(FIRM_QUESTIONNAIRE);
  });

  test('a firm on the defaults reads null provenance', async () => {
    const { client } = apiClient(() =>
      jsonResponse(
        { ...FIRM_QUESTIONNAIRE, isDefault: true, updatedAt: null, updatedBy: null },
        200,
      ),
    );

    const questionnaire = await client.getFirmQuestionnaire();

    expect(questionnaire.isDefault).toBe(true);
    expect(questionnaire.updatedBy).toBeNull();
  });

  test('PUTs the whole config, sending null instructions as null', async () => {
    const { stub, client } = apiClient(() => jsonResponse(FIRM_QUESTIONNAIRE, 200));

    await client.saveFirmQuestionnaire({
      sections: [
        { id: 'personal_information', enabled: true, instructions: null },
        { id: 'property', enabled: false, instructions: 'At the office.' },
      ],
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/questionnaire`);
    expect(seen.headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(seen.body)).toEqual({
      sections: [
        { id: 'personal_information', enabled: true, instructions: null },
        { id: 'property', enabled: false, instructions: 'At the office.' },
      ],
    });
  });

  test('a refused save carries the per-section messages', async () => {
    const { client } = apiClient(() =>
      jsonResponse(
        {
          error: 'validation failed: sections.personal_information.enabled',
          fields: {
            'sections.personal_information.enabled': 'Personal information is always on.',
          },
        },
        400,
      ),
    );

    const error = asApiValidationException(
      await rejection(
        client.saveFirmQuestionnaire({
          sections: [{ id: 'personal_information', enabled: false, instructions: null }],
        }),
      ),
    );

    expect(error.fields).toEqual({
      'sections.personal_information.enabled': 'Personal information is always on.',
    });
  });

  test('DELETEs to reset to the defaults', async () => {
    const { stub, client } = apiClient(() =>
      jsonResponse(
        { ...FIRM_QUESTIONNAIRE, isDefault: true, updatedAt: null, updatedBy: null },
        200,
      ),
    );

    const reset = await client.resetFirmQuestionnaire();

    const seen = stub.lastRequest();
    expect(seen.method).toBe('DELETE');
    expect(seen.url).toBe(`${BASE_URL}/v1/firm/questionnaire`);
    expect(reset.isDefault).toBe(true);
  });

  test.each([
    ['an unknown section id', { ...FIRM_QUESTIONNAIRE.sections[0], id: 'hobbies' }],
    ['a missing switch', { ...FIRM_QUESTIONNAIRE.sections[0], enabled: undefined }],
  ])('refuses a firm questionnaire with %s', async (_label, section) => {
    const { client } = apiClient(() =>
      jsonResponse({ ...FIRM_QUESTIONNAIRE, sections: [section] }, 200),
    );

    await expect(client.getFirmQuestionnaire()).rejects.toThrow();
  });

  // Copied from core/questions.py::portal_sections_json (each section's
  // questions trimmed to one, verbatim).
  const PORTAL_QUESTIONNAIRE = {
    sections: [
      {
        id: 'personal_information',
        title: 'Personal information',
        instructions:
          'Tell us who you are and where you live. Use your full legal name as it appears on your identification, and list any other names you have used in the last eight years.',
        questions: [
          {
            id: 'personal_information.legal_name',
            text: 'What is your full legal name?',
            repeats: false,
            perDebtor: true,
            inputs: [
              { key: 'given', label: 'First name', type: 'text', required: true },
              { key: 'middle', label: 'Middle name', type: 'text', required: false },
              { key: 'surname', label: 'Last name', type: 'text', required: true },
              {
                key: 'suffix',
                label: 'Suffix',
                type: 'text',
                required: false,
                help: 'Jr., Sr., III',
              },
            ],
            help: "As it appears on your driver's license or other identification.",
          },
        ],
      },
      {
        id: 'debts',
        title: 'Debts',
        instructions: 'Bring your statements.',
        questions: [
          {
            id: 'debts.creditor',
            text: 'Who do you owe money to?',
            repeats: true,
            perDebtor: false,
            inputs: [
              {
                key: 'name',
                label: 'Name of the person or company',
                type: 'text',
                required: true,
              },
              { key: 'address', label: 'Their address', type: 'address', required: false },
            ],
            help: 'Add each person or company you owe, including debts you dispute. Use the name and address on their latest statement or letter.',
          },
        ],
      },
    ],
  };

  test('GETs the portal questionnaire: the enabled sections, as the client reads them', async () => {
    const { stub, client } = apiClient(() => jsonResponse(PORTAL_QUESTIONNAIRE, 200));

    const questionnaire = await client.getPortalQuestionnaire(PORTAL_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/portal/cases/${PORTAL_CASE_ID}/questionnaire`);
    expect(questionnaire).toEqual(PORTAL_QUESTIONNAIRE);
  });

  test('a revoked client reading the questionnaire is a 403', async () => {
    const { client } = apiClient(() =>
      jsonResponse(
        {
          error: 'Forbidden',
          message: 'you do not have access to a case through the client portal',
        },
        403,
      ),
    );

    const error = asApiException(await rejection(client.getPortalQuestionnaire(PORTAL_CASE_ID)));

    expect(error).not.toBeInstanceOf(ApiUnauthorizedException);
    expect(error.statusCode).toBe(403);
  });

  test('refuses a question with an input type the client cannot render', async () => {
    const [first] = PORTAL_QUESTIONNAIRE.sections;
    const broken = {
      sections: [
        {
          ...first,
          questions: [
            {
              ...first?.questions[0],
              inputs: [{ key: 'x', label: 'X', type: 'slider', required: false }],
            },
          ],
        },
      ],
    };
    const { client } = apiClient(() => jsonResponse(broken, 200));

    await expect(client.getPortalQuestionnaire(PORTAL_CASE_ID)).rejects.toThrow();
  });
});

describe('the client questionnaire answers (ADR 0023 PR 4)', () => {
  function apiClient(respond: () => Response) {
    const stub = stubFetch(respond);
    const client = new InsolviaApiClient(BASE_URL, {
      fetch: stub.fetch,
      accessToken: () => ACCESS_TOKEN,
    });
    return { stub, client };
  }

  // Copied from core/questions.py::answer_json.
  const ANSWER = {
    id: '00000000-0000-4000-8000-0000000a45e1',
    questionId: 'personal_information.legal_name',
    sectionId: 'personal_information',
    filingRole: 'debtor_1',
    value: { given: 'Patricia', surname: 'Example' },
    status: 'pending',
    createdAt: '2099-01-01T00:00:00.000000Z',
    updatedAt: '2099-01-01T00:00:00.000000Z',
  };

  test('GETs the client’s own answers', async () => {
    const { stub, client } = apiClient(() => jsonResponse({ answers: [ANSWER] }, 200));

    const answers = await client.listPortalAnswers(PORTAL_CASE_ID);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('GET');
    expect(seen.url).toBe(`${BASE_URL}/v1/portal/cases/${PORTAL_CASE_ID}/answers`);
    expect(answers).toEqual([ANSWER]);
  });

  test('POSTs an answer, leaving filingRole off when not given', async () => {
    const { stub, client } = apiClient(() => jsonResponse(ANSWER, 201));

    const created = await client.createPortalAnswer(PORTAL_CASE_ID, {
      questionId: 'personal_information.legal_name',
      value: { given: 'Patricia', surname: 'Example' },
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('POST');
    expect(seen.url).toBe(`${BASE_URL}/v1/portal/cases/${PORTAL_CASE_ID}/answers`);
    expect(seen.headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(seen.body)).toEqual({
      questionId: 'personal_information.legal_name',
      value: { given: 'Patricia', surname: 'Example' },
    });
    expect(created).toEqual(ANSWER);
  });

  test('POSTs the filing role when a two-role client names it', async () => {
    const { stub, client } = apiClient(() =>
      jsonResponse({ ...ANSWER, filingRole: 'debtor_2' }, 201),
    );

    await client.createPortalAnswer(PORTAL_CASE_ID, {
      questionId: 'personal_information.legal_name',
      filingRole: 'debtor_2',
      value: { given: 'Sam', surname: 'Example' },
    });

    expect(JSON.parse(stub.lastRequest().body)).toEqual({
      questionId: 'personal_information.legal_name',
      filingRole: 'debtor_2',
      value: { given: 'Sam', surname: 'Example' },
    });
  });

  test('a refused answer names the box to fix', async () => {
    const { client } = apiClient(() =>
      jsonResponse(
        {
          error: 'validation failed: value.surname',
          fields: { 'value.surname': 'This is required.' },
        },
        400,
      ),
    );

    const error = asApiValidationException(
      await rejection(
        client.createPortalAnswer(PORTAL_CASE_ID, {
          questionId: 'personal_information.legal_name',
          value: { given: 'Patricia' },
        }),
      ),
    );

    expect(error.fields).toEqual({ 'value.surname': 'This is required.' });
  });

  test('PUTs a changed value to the answer', async () => {
    const { stub, client } = apiClient(() =>
      jsonResponse({ ...ANSWER, value: { given: 'Pat', surname: 'Example' } }, 200),
    );

    const updated = await client.updatePortalAnswer(PORTAL_CASE_ID, ANSWER.id, {
      given: 'Pat',
      surname: 'Example',
    });

    const seen = stub.lastRequest();
    expect(seen.method).toBe('PUT');
    expect(seen.url).toBe(`${BASE_URL}/v1/portal/cases/${PORTAL_CASE_ID}/answers/${ANSWER.id}`);
    expect(JSON.parse(seen.body)).toEqual({ value: { given: 'Pat', surname: 'Example' } });
    expect(updated.value).toEqual({ given: 'Pat', surname: 'Example' });
  });

  test('a reviewed answer refuses a change with a 409', async () => {
    const { client } = apiClient(() =>
      jsonResponse(
        {
          error: 'Conflict',
          message: 'this answer has already been reviewed (status: accepted)',
        },
        409,
      ),
    );

    const error = asApiException(
      await rejection(client.updatePortalAnswer(PORTAL_CASE_ID, ANSWER.id, {})),
    );

    expect(error.statusCode).toBe(409);
  });

  test('DELETEs to withdraw', async () => {
    const { stub, client } = apiClient(() => jsonResponse({ ...ANSWER, status: 'withdrawn' }, 200));

    const withdrawn = await client.withdrawPortalAnswer(PORTAL_CASE_ID, ANSWER.id);

    const seen = stub.lastRequest();
    expect(seen.method).toBe('DELETE');
    expect(seen.url).toBe(`${BASE_URL}/v1/portal/cases/${PORTAL_CASE_ID}/answers/${ANSWER.id}`);
    expect(withdrawn.status).toBe('withdrawn');
  });

  test('the review queue maps a client answer’s question and display name', async () => {
    const { client } = apiClient(() =>
      jsonResponse(
        {
          candidates: [
            {
              id: ANSWER.id,
              entityType: 'debtors',
              status: 'pending',
              payload: { name: { given: 'Patricia', surname: 'Example' } },
              origin: { channel: 'client', appClientId: 'exampleportalclient', subject: SUBJECT },
              createdAt: ANSWER.createdAt,
              updatedAt: ANSWER.updatedAt,
              locator: {
                kind: 'question',
                section_id: 'personal_information',
                question_id: 'personal_information.legal_name',
                filing_role: 'debtor_1',
              },
              question: {
                id: 'personal_information.legal_name',
                sectionId: 'personal_information',
                sectionTitle: 'Personal information',
                text: 'What is your full legal name?',
                filingRole: 'debtor_1',
              },
              client: { displayName: 'Pat Example' },
            },
          ],
        },
        200,
      ),
    );

    const [candidate] = await client.listExtractionCandidates(
      'a3f1e9d0-4b2c-4d1e-9a7f-6c8e0d1f2a3b',
    );

    expect(candidate?.question).toEqual({
      id: 'personal_information.legal_name',
      sectionId: 'personal_information',
      sectionTitle: 'Personal information',
      text: 'What is your full legal name?',
      filingRole: 'debtor_1',
    });
    expect(candidate?.client).toEqual({ displayName: 'Pat Example' });
    expect(candidate?.locatorPage).toBeUndefined();
  });

  test('client_answered is a provenance source', () => {
    expect(PROVENANCE_SOURCES).toContain('client_answered');
  });
});
