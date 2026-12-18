import { screen, userEvent } from '@testing-library/react-native';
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
 * the real router (#502): gated on `client_portal`; each debtor's client
 * login and this case's facts; hide/show and the shared login at add_edit.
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
    readonly clients?: readonly ReturnType<typeof row>[];
    readonly shareStatus?: number;
  }

  /** The case page, with the panel's routes answered from a mutable list. */
  function open({ clientPortal, debtors = [], clients = [], shareStatus = 200 }: Setup) {
    let current = clients.map((each) => ({ ...each }));
    const route = routeFetch({
      '/oauth2/token': tokenEndpointResponse,
      '/v1/me': () => jsonResponse(200, me(clientPortal)),
      '/v1/firm/directory': () => jsonResponse(200, { people: [] }),
      [`/v1/cases/${CASE_ID}/portal/clients`]: () => jsonResponse(200, { clients: current }),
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
    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const visibility = url.match(/\/portal\/clients\/([^/?]+)$/);
      if (visibility !== null && method === 'PUT') {
        const { hidden } = JSON.parse(String(init?.body)) as { hidden: boolean };
        current = current.map((each) =>
          each.clientId === visibility[1] ? { ...each, hidden } : each,
        );
        return Promise.resolve(jsonResponse(200, { clientId: visibility[1], hidden }));
      }
      if (url.endsWith('/portal/shared-login') && method === 'PUT') {
        if (shareStatus !== 200) {
          return Promise.resolve(
            jsonResponse(shareStatus, {
              error: 'ConflictError',
              message: 'the other debtor has portal access of their own',
            }),
          );
        }
        const { clientId } = JSON.parse(String(init?.body)) as { clientId: string };
        current = current.map((each) => ({ ...each, sharedLogin: each.clientId === clientId }));
        return Promise.resolve(jsonResponse(200, { clientId, sharedLogin: true }));
      }
      if (url.endsWith('/portal/shared-login') && method === 'DELETE') {
        current = current.map((each) => ({ ...each, sharedLogin: false }));
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return route(url);
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    renderRouter('src/app', { initialUrl: `/cases/${CASE_ID}` });
    return fetchMock;
  }

  function writes(fetchMock: jest.Mock) {
    return (fetchMock.mock.calls as [string, RequestInit | undefined][])
      .filter(([url, init]) => url.includes('/portal/') && (init?.method ?? 'GET') !== 'GET')
      .map(([url, init]) =>
        `${init?.method} ${url.split(`/cases/${CASE_ID}`)[1]} ${init?.body ?? ''}`.trim(),
      );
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

    expect(await screen.findByRole('heading', { name: 'Details' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Client portal' })).toBeNull();
    expect(
      (fetchMock.mock.calls as [string][]).filter(([url]) => url.includes('/portal/')),
    ).toEqual([]);
  });

  it("lists each debtor with their client login and this case's facts", async () => {
    open({
      clientPortal: 'view_only',
      debtors: [debtor('debtor_1', 'Pat'), debtor('debtor_2', 'Sam')],
      clients: [
        row('debtor_1', 'active', { sharedLogin: true }),
        row('debtor_2', null, { hidden: true }),
      ],
    });

    expect(await screen.findByText('Pat Example')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Debtor 1 · their login answers for both debtors')).toBeTruthy();
    expect(screen.getByText('Not invited')).toBeTruthy();
    expect(
      screen.getByText('Debtor 2 · case hidden from them · invite them from their client page'),
    ).toBeTruthy();
    // view_only: the facts, and no control to change them.
    expect(screen.queryByRole('button', { name: /Hide this case|Share login/ })).toBeNull();
  });

  it('hides the case from a client and shows it again', async () => {
    const fetchMock = open({
      clientPortal: 'add_edit',
      debtors: [debtor('debtor_1', 'Pat')],
      clients: [row('debtor_1', 'active')],
    });

    await userEvent.press(
      await screen.findByRole('button', { name: 'Hide this case from Pat Example' }),
    );
    expect(await screen.findByText('Hidden from Pat Example.')).toBeTruthy();
    await userEvent.press(
      await screen.findByRole('button', { name: 'Show this case to Pat Example' }),
    );

    expect(await screen.findByText('Pat Example can see this case again.')).toBeTruthy();
    expect(writes(fetchMock)).toEqual([
      `PUT /portal/clients/${row('debtor_1', null).clientId} {"hidden":true}`,
      `PUT /portal/clients/${row('debtor_1', null).clientId} {"hidden":false}`,
    ]);
  });

  it('shares one debtor’s login on a joint case, and ends it', async () => {
    const fetchMock = open({
      clientPortal: 'add_edit',
      debtors: [debtor('debtor_1', 'Pat'), debtor('debtor_2', 'Sam')],
      clients: [row('debtor_1', 'active'), row('debtor_2', null)],
    });

    // Only the debtor with live access can share; the one without cannot.
    expect(
      await screen.findByRole('button', {
        name: 'Share login — Pat Example signs in for both debtors',
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Share login/ })).toHaveLength(1);
    await userEvent.press(
      screen.getByRole('button', { name: 'Share login — Pat Example signs in for both debtors' }),
    );
    await userEvent.press(await screen.findByRole('button', { name: 'End shared login' }));

    expect(await screen.findByText('The shared login has ended.')).toBeTruthy();
    expect(writes(fetchMock)).toEqual([
      `PUT /portal/shared-login {"clientId":"${row('debtor_1', null).clientId}"}`,
      'DELETE /portal/shared-login',
    ]);
  });

  it('says why the server refused a share', async () => {
    open({
      clientPortal: 'add_edit',
      debtors: [debtor('debtor_1', 'Pat'), debtor('debtor_2', 'Sam')],
      clients: [row('debtor_1', 'active'), row('debtor_2', null)],
      shareStatus: 409,
    });

    await userEvent.press(
      await screen.findByRole('button', {
        name: 'Share login — Pat Example signs in for both debtors',
      }),
    );

    expect(await screen.findByText(/has portal access of their own/)).toBeTruthy();
  });
});
