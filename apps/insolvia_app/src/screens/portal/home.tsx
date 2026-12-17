import type { PortalCase, PortalMe } from '@insolvia-ai/api-client';
import { ApiException } from '@insolvia-ai/api-client';
import { Button, List } from '@insolvia-ai/design-system';
import { Link, Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { usePortalApi } from '@/api/use-portal-api';
import { Heading } from '@/components/heading';
import { PortalShell } from '@/components/portal-shell';
import { StatusScreen } from '@/components/status-screen';
import { usePortalSession } from '@/session';
import { fontSizes, spacing, useTheme } from '@/theme';

import { STAGES } from './case-home';

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly me: PortalMe; readonly cases: readonly PortalCase[] }
  | { readonly kind: 'refused' }
  | { readonly kind: 'error' };

/**
 * `/portal` — the client's landing screen (#502): the cases their firm lets
 * them see (`GET /v1/portal/cases`), each opening at `/portal/cases/<id>`.
 * A client with one case goes straight to it.
 *
 * A **403**, or a list the firm has hidden every case from, is its own
 * state and not an error: the person signed in fine and has nothing to open,
 * and the one useful instruction is the ADR's — talk to your law firm.
 */
export function PortalHome() {
  const theme = useTheme();
  const { call } = usePortalApi();
  const { signOut } = usePortalSession();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const result = await call(async (client) => ({
          me: await client.getPortalMe(),
          cases: await client.listPortalCases(),
        }));
        if (!live || !result.ok) return;
        const { me, cases } = result.value;
        setState(cases.length === 0 ? { kind: 'refused' } : { kind: 'ready', me, cases });
      } catch (cause) {
        if (!live) return;
        setState(
          cause instanceof ApiException && cause.statusCode === 403
            ? { kind: 'refused' }
            : { kind: 'error' },
        );
      }
    })();
    return () => {
      live = false;
    };
  }, [call]);

  if (state.kind === 'loading') {
    return (
      <StatusScreen
        defer
        shell={PortalShell}
        title="Opening your portal"
        message="One moment while we find your cases."
      />
    );
  }
  if (state.kind === 'refused') {
    return (
      <StatusScreen
        tone="error"
        shell={PortalShell}
        title="No case is linked to this sign-in"
        message={
          'You are signed in, but this account does not have access to a case in the client ' +
          'portal. If you expected one, please contact your law firm.'
        }
        actions={
          <Button size="sm" intent="secondary" onPress={signOut} style={styles.action}>
            Sign out
          </Button>
        }
      />
    );
  }
  if (state.kind === 'error') {
    return (
      <StatusScreen
        tone="error"
        shell={PortalShell}
        title="Your portal could not be opened"
        message="Insolvia could not be reached just now. Reload the page to try again."
      />
    );
  }

  const { me, cases } = state;
  const [only] = cases;
  if (cases.length === 1 && only !== undefined) {
    return <Redirect href={`/portal/cases/${only.id}`} />;
  }

  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  return (
    <PortalShell>
      <Heading level={1}>Welcome, {me.displayName}</Heading>
      <Text style={[styles.lede, muted]}>
        {me.firm.name} is working on these cases with you. Choose one to see where it stands.
      </Text>
      <List.Root>
        <List.Group label="Your cases" count={cases.length}>
          {cases.map((item) => {
            const label = `Chapter ${String(item.status.chapter)} · ${STAGES[item.status.stage].label}`;
            return (
              <List.Item key={item.id}>
                <Link
                  href={`/portal/cases/${item.id}`}
                  numberOfLines={1}
                  style={[
                    styles.caseLink,
                    { color: theme.colors.ink, fontFamily: theme.typography.body },
                  ]}
                >
                  {label}
                </Link>
              </List.Item>
            );
          })}
        </List.Group>
      </List.Root>
    </PortalShell>
  );
}

const styles = StyleSheet.create({
  action: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
  },
  caseLink: {
    flex: 1,
    fontSize: fontSizes.body,
    fontWeight: '500',
  },
  lede: {
    fontSize: fontSizes.body,
    lineHeight: 24,
  },
});
