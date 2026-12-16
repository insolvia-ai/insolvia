import { screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import type { AuthConfig } from '@/config/environment';
import { writeRefreshToken } from '@/session';
import {
  caseBody,
  installFakeBrowser,
  jsonResponse,
  routeFetch,
  TEST_AUTH_CONFIG,
  tokenEndpointResponse,
} from '@/session/testing';
import type { FakeBrowser } from '@/session/testing';

/**
 * The firm's "Client portal" panel on the case overview (ADR 0023), through
 * the real router: gated on `client_portal`, and read-only since #501 —
 * each debtor's client login and this case's facts, with no invite form.
 */

let mockAuthConfig: AuthConfig | null = null;

jest.mock('@/config/environment', () => ({
  ...jest.requireActual('@/config/environment'),
  resolveAuthConfig: () => mockAuthConfig,
}));

const CASE_ID = '00000000-0000-4000-8000-0000000000c1';
const PAT = '00000000-0000-4000-8000-0000000000a1';

function me(clientPortal: string | undefined) {
  return {
    subject: '00000000-0000-4000-8000-00000000a11c',
    username: null,
    clientId: 'exampleappclientid000000',
    scopes: [],
    expiresAt: null,
    firm: {
      id: '00000000-0000-4000-8000-00000000f18a',
      name: 'Example & Partners',
      role: 'attorney',
      firstName: 'Alice',
      lastName: 'Attorney',
      displayName: 'Alice Attorney',
      isAdmin: false,
      accessAllCases: true,
      signatureBlock: null,
      defaultChapter: null,
      defaultCourt: null,
      defaultDivision: null,
      letterhead: null,
      permissions: {
        cases: 'add_edit',
        intake: 'add_edit',
        documents: 'add_edit',
        extraction_review: 'hidden',
        creditor_library: 'hidden',
        notes: 'hidden',
        firm_administration: 'hidden',
        ...(clientPortal === undefined ? {} : { client_portal: clientPortal }),
      },
    },
  };
}

function debtor(role: 'debtor_1' | 'debtor_2', given: string, email?: string) {
  return {
    id: role,
    case_id: CASE_ID,
    filing_role: role,
    created_at: '2026-08-04T10:00:00.000000Z',
    updated_at: '2026-08-04T10:00:00.000000Z',
    provenance: {},
    name: { given, surname: 'Example' },
    ...(email === undefined ? {} : { email }),
  };
}

/** One row of `GET /v1/cases/{caseId}/portal/clients` (#501). */
function row(
  role: 'debtor_1' | 'debtor_2',
  status: 'invited' | 'active' | 'revoked' | null,
  facts: { hidden?: boolean; sharedLogin?: boolean } = {},
) {
  return {
    filingRole: role,
    clientId: `00000000-0000-4000-8000-0000000000${role === 'debtor_1' ? 'd1' : 'd2'}`,
    portal:
      status === null
        ? null
        : {
            subject: PAT,
            email: 'pat@example.test',
            status,
            invitedBy: '00000000-0000-4000-8000-00000000a11c',
            createdAt: '2026-09-28T10:00:00.000000Z',
            updatedAt: '2026-09-28T10:00:00.000000Z',
          },
    hidden: facts.hidden ?? false,
    sharedLogin: facts.sharedLogin ?? false,
  };
}

describe('the client portal panel', () => {
  let browser: FakeBrowser;
  const realFetch = globalThis.fetch;

  interface Setup {
    readonly clientPortal?: string;
    readonly debtors?: readonly unknown[];
    readonly clients?: readonly unknown[];
  }

  function open({ clientPortal, debtors = [], clients = [] }: Setup) {
    const route = routeFetch({
      '/oauth2/token': tokenEndpointResponse,
      '/v1/me': () => jsonResponse(200, me(clientPortal)),
      '/v1/firm/directory': () => jsonResponse(200, { people: [] }),
      [`/v1/cases/${CASE_ID}/portal/clients`]: () => jsonResponse(200, { clients }),
      [`/v1/cases/${CASE_ID}/debtors`]: () => jsonResponse(200, { debtors }),
      [`/v1/cases/${CASE_ID}/documents`]: () => jsonResponse(200, { documents: [] }),
      [`/v1/cases/${CASE_ID}/creditors`]: () => jsonResponse(200, { creditors: [] }),
      [`/v1/cases/${CASE_ID}/packets`]: () => jsonResponse(200, { packets: [] }),
      [`/v1/cases/${CASE_ID}/assignees`]: () => jsonResponse(200, { assignees: [] }),
      [`/v1/cases/${CASE_ID}/events`]: () => jsonResponse(200, { events: [] }),
      [`/v1/cases/${CASE_ID}/tasks`]: () => jsonResponse(200, { tasks: [] }),
      [`/v1/cases/${CASE_ID}/summary`]: () => jsonResponse(500, {}),
      [`/v1/cases/${CASE_ID}`]: () => jsonResponse(200, caseBody(CASE_ID)),
    });
    const fetchMock = jest.fn((url: string, _init?: RequestInit) => route(url));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    renderRouter('src/app', { initialUrl: `/cases/${CASE_ID}` });
    return fetchMock;
  }

  function requests(fetchMock: jest.Mock, fragment: string) {
    return fetchMock.mock.calls
      .filter((call) => String(call[0]).includes(fragment))
      .map((call) => ({
        method: (call[1] as RequestInit | undefined)?.method ?? 'GET',
        body: (call[1] as RequestInit | undefined)?.body,
      }));
  }

  beforeEach(() => {
    mockAuthConfig = TEST_AUTH_CONFIG;
    browser = installFakeBrowser();
    writeRefreshToken('stored-refresh-token');
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    browser.restore();
    jest.clearAllMocks();
  });

  it('is absent for a firm user without client_portal — hidden by default', async () => {
    const fetchMock = open({});

    expect(await screen.findByRole('heading', { name: 'Notes' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Client portal' })).toBeNull();
    expect(requests(fetchMock, '/portal/')).toEqual([]);
  });

  it("lists each debtor with their client login and this case's facts", async () => {
    open({
      clientPortal: 'add_edit',
      debtors: [debtor('debtor_1', 'Pat'), debtor('debtor_2', 'Sam')],
      clients: [
        row('debtor_1', 'active', { sharedLogin: true }),
        row('debtor_2', null, { hidden: true }),
      ],
    });

    expect(await screen.findByText('Pat Example')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('pat@example.test · shared login for both debtors')).toBeTruthy();
    expect(screen.getByText('Sam Example')).toBeTruthy();
    expect(screen.getByText('Not invited')).toBeTruthy();
    expect(screen.getByText('No portal login · case hidden from them')).toBeTruthy();
  });

  it('offers no invite form, and says where portal access now lives', async () => {
    open({
      clientPortal: 'add_edit',
      debtors: [debtor('debtor_1', 'Pat')],
      clients: [row('debtor_1', 'invited')],
    });

    expect(await screen.findByText(/move to the client's page/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Invite a client' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Revoke|Re-send|Send invitation/ })).toBeNull();
  });
});
