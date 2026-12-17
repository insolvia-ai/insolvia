import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import type { AuthConfig } from '@/config/environment';
import { writeRefreshToken } from '@/session';
import { installFakeBrowser, jsonResponse, TEST_AUTH_CONFIG } from '@/session/testing';
import type { FakeBrowser } from '@/session/testing';

import { ALICE, caseBody, clientFetch, firmClient, member } from './testing';
import type { Respond } from './testing';

let mockAuthConfig: AuthConfig | null = null;

jest.mock('@/config/environment', () => ({
  ...jest.requireActual('@/config/environment'),
  resolveAuthConfig: () => mockAuthConfig,
}));

const JORDAN = firmClient('00000000-0000-4000-8000-0000000c11a0', 'Jordan', 'Example', {
  email: 'jordan@example.test',
});

function access(status: 'invited' | 'active' | 'revoked', email = 'jordan@example.test') {
  return {
    subject: '00000000-0000-4000-8000-0000000000a1',
    email,
    status,
    invitedBy: ALICE,
    createdAt: '2026-09-27T09:00:00.000000Z',
    updatedAt: '2026-09-27T09:00:00.000000Z',
  };
}

type Portal = ReturnType<typeof access> | null;

/** The record, its one case, and the portal routes, answered from `portal`. */
function respond(initial: Portal, client: Record<string, unknown> = JORDAN): Respond {
  let portal = initial;
  const answer = () => jsonResponse(200, { clientId: JORDAN.id, portal });
  return (url, init) => {
    if (url.endsWith('/cases')) {
      return jsonResponse(200, { cases: [{ filing_role: 'debtor_1', case: caseBody('c1') }] });
    }
    if (url.endsWith('/portal/invitation')) {
      portal = access('invited');
      return jsonResponse(201, { clientId: JORDAN.id, portal });
    }
    if (url.endsWith('/portal/resend')) return answer();
    if (url.endsWith('/portal/revoke')) {
      portal = portal === null ? null : { ...portal, status: 'revoked' };
      return answer();
    }
    if (url.endsWith('/portal') && (init?.method ?? 'GET') === 'GET') return answer();
    if (url.includes('/v1/firm/clients/')) return jsonResponse(200, client);
    return undefined;
  };
}

/**
 * The client portal section of `/clients/<id>` (#502): the login's status,
 * invite / re-send / revoke, and the note when the login's address is no
 * longer the record's — behind `client_portal`.
 */
describe('a client’s portal access', () => {
  let browser: FakeBrowser;
  const realFetch = globalThis.fetch;

  function signedIn(answer: Respond, portal: 'hidden' | 'view_only' | 'add_edit' = 'add_edit') {
    const fetchMock = clientFetch(answer, member({ portal }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    renderRouter('src/app', { initialUrl: `/clients/${JORDAN.id}` });
    return fetchMock;
  }

  const posts = (fetchMock: jest.Mock) =>
    (fetchMock.mock.calls as [string, RequestInit | undefined][])
      .filter(([url, init]) => init?.method === 'POST' && url.includes('/portal/'))
      .map(([url]) => url.split('/portal/')[1]);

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

  it('invites a client who was never invited, at the record’s address', async () => {
    const fetchMock = signedIn(respond(null));

    expect(await screen.findByText('Not invited')).toBeTruthy();
    await userEvent.press(screen.getByRole('button', { name: 'Invite to the portal' }));

    expect(await screen.findByText('Invitation sent.')).toBeTruthy();
    expect(screen.getByText('Invited')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Re-send invitation' })).toBeTruthy();
    expect(posts(fetchMock)).toEqual(['invitation']);
  });

  it('re-sends an unused invitation', async () => {
    const fetchMock = signedIn(respond(access('invited')));

    await userEvent.press(await screen.findByRole('button', { name: 'Re-send invitation' }));

    expect(await screen.findByText('Invitation sent again.')).toBeTruthy();
    expect(posts(fetchMock)).toEqual(['resend']);
  });

  it('revokes only after asking, and then offers to invite again', async () => {
    const fetchMock = signedIn(respond(access('active')));

    expect(await screen.findByText('They sign in as jordan@example.test.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Re-send invitation' })).toBeNull();
    await userEvent.press(screen.getByRole('button', { name: 'Revoke access' }));
    expect(posts(fetchMock)).toEqual([]);
    expect(await screen.findByText('Revoke Jordan Example’s portal access?')).toBeTruthy();
    await userEvent.press(screen.getAllByRole('button', { name: 'Revoke access' }).at(-1)!);

    expect(await screen.findByText('Portal access revoked.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Invite again' })).toBeTruthy();
    expect(posts(fetchMock)).toEqual(['revoke']);
  });

  it('says which address the login uses when the record’s email has changed', async () => {
    signedIn(respond(access('active', 'old@example.test')));

    expect(
      await screen.findByText(
        'Portal login uses old@example.test, not the email on this record. To move it, revoke access and invite them again.',
      ),
    ).toBeTruthy();
  });

  it('says what the server refused', async () => {
    const base = respond(null);
    signedIn((url, init) =>
      url.endsWith('/portal/invitation')
        ? jsonResponse(400, {
            error: 'ValidationError',
            message: 'this client has no case to invite them to yet',
          })
        : base(url, init),
    );

    await userEvent.press(await screen.findByRole('button', { name: 'Invite to the portal' }));

    expect(await screen.findByText(/no case to invite them to yet/)).toBeTruthy();
  });

  it('shows the status but no actions at view-only', async () => {
    signedIn(respond(access('invited')), 'view_only');
    expect(await screen.findByText('Invited')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Re-send invitation' })).toBeNull();
  });

  it('is absent without client_portal', async () => {
    const fetchMock = signedIn(respond(null), 'hidden');
    await screen.findByRole('heading', { name: 'Jordan Example' });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Client portal' })).toBeNull();
    });
    expect((fetchMock.mock.calls as [string][]).some(([url]) => url.endsWith('/portal'))).toBe(
      false,
    );
  });
});
