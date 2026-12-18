import { ApiException } from '@insolvia-ai/api-client';
import type { ClientRole, Debtor, PortalClient } from '@insolvia-ai/api-client';
import { Badge, Button } from '@insolvia-ai/design-system';
import { Link } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { badgeInRow } from '@/components/badge-in-row';
import { useApi } from '@/api/use-api';
import { PORTAL_STATUS_INTENT, PORTAL_STATUS_LABEL, serverMessage } from '@/components/case-status';
import { personName } from '@/components/case-shell';
import { FILING_ROLE_LABEL } from '@/components/client-names';
import { LiveStatus } from '@/components/live-status';
import { fontSizes, spacing, useTheme } from '@/theme';

/**
 * The firm side of the client portal, on the case (#502): each debtor, the
 * portal login of the client record they name, and this case's own facts
 * for them — hidden from that client, or one login answering for both.
 *
 * Access belongs to the CLIENT, so inviting, re-sending and revoking are on
 * the client's page, which each name links to. What is the CASE's is here:
 * hide or show it for a client, and on a joint case let one debtor's login
 * answer for both while the other has none of their own. The server refuses
 * a share it does not allow (409), and the panel says why.
 *
 * Rendered only for a caller who holds `client_portal` (the overview decides,
 * from the same `permits` courtesy every gated surface uses); the API
 * re-checks every call regardless.
 */
export interface PortalPanelProps {
  readonly caseId: string;
  readonly debtors: readonly Debtor[];
  /** `client_portal` at `add_edit`. */
  readonly mayEdit: boolean;
}

type ListState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly clients: readonly PortalClient[] }
  | { readonly kind: 'error' };

export function PortalPanel({ caseId, debtors, mayEdit }: PortalPanelProps) {
  const theme = useTheme();
  const { call } = useApi();
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState(false);

  const names = namesByRole(debtors);

  const load = useCallback(async () => {
    try {
      const result = await call((client) => client.listPortalClients(caseId));
      if (result.ok) setList({ kind: 'ready', clients: result.value });
    } catch {
      setList({ kind: 'error' });
    }
  }, [call, caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (write: Parameters<typeof call>[0], done: string): Promise<void> => {
    setBusy(true);
    setProblem(false);
    setStatus('');
    try {
      const result = await call(write);
      if (result.ok) setStatus(done);
    } catch (cause) {
      setProblem(true);
      setStatus(
        cause instanceof ApiException
          ? serverMessage(cause, 'That could not be done.')
          : 'Could not reach Insolvia. Try again.',
      );
    } finally {
      await load();
      setBusy(false);
    }
  };

  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  const danger = { color: theme.colors.danger, fontFamily: theme.typography.body };

  if (list.kind !== 'ready') {
    return (
      <LiveStatus
        live={list.kind === 'error' ? 'assertive' : 'polite'}
        tone={[styles.body, list.kind === 'error' ? danger : muted]}
      >
        {list.kind === 'error'
          ? 'Could not load this case’s portal access. Reload the page to try again.'
          : 'Loading this case’s portal access…'}
      </LiveStatus>
    );
  }
  if (list.clients.length === 0) {
    return (
      <Text style={[styles.body, muted]}>
        No debtor on this case is linked to a client record yet.
      </Text>
    );
  }

  const live = (row: PortalClient) => row.portal !== null && row.portal.status !== 'revoked';
  const shared = list.clients.find((row) => row.sharedLogin);
  const joint = list.clients.length === 2;

  return (
    <View style={styles.panel}>
      {list.clients.map((row) => {
        const name = names[row.filingRole] ?? FILING_ROLE_LABEL[row.filingRole];
        const key = row.portal?.status ?? 'none';
        const other = list.clients.find((each) => each.clientId !== row.clientId);
        const mayShare =
          joint && shared === undefined && live(row) && other !== undefined && !live(other);
        return (
          <View key={row.filingRole} style={[styles.row, { borderBottomColor: theme.colors.line }]}>
            <View style={styles.head}>
              <Link
                href={`/clients/${row.clientId}`}
                aria-label={`${name}, ${FILING_ROLE_LABEL[row.filingRole]} — client page`}
                numberOfLines={1}
                style={[
                  styles.name,
                  { color: theme.colors.ink, fontFamily: theme.typography.body },
                ]}
              >
                {name}
              </Link>
              <Badge style={badgeInRow} intent={PORTAL_STATUS_INTENT[key]} size="sm">
                {PORTAL_STATUS_LABEL[key]}
              </Badge>
            </View>
            <Text style={[styles.meta, muted]}>
              {[
                FILING_ROLE_LABEL[row.filingRole],
                row.hidden ? 'case hidden from them' : null,
                row.sharedLogin ? 'their login answers for both debtors' : null,
                row.portal === null ? 'invite them from their client page' : null,
              ]
                .filter((part) => part !== null)
                .join(' · ')}
            </Text>
            {mayEdit ? (
              <View style={styles.actions}>
                <Button
                  size="sm"
                  intent="secondary"
                  disabled={busy}
                  aria-label={`${row.hidden ? 'Show this case to' : 'Hide this case from'} ${name}`}
                  onPress={() =>
                    void act(
                      (client) => client.setPortalCaseHidden(caseId, row.clientId, !row.hidden),
                      row.hidden ? `${name} can see this case again.` : `Hidden from ${name}.`,
                    )
                  }
                >
                  {row.hidden ? 'Show this case' : 'Hide this case'}
                </Button>
                {mayShare ? (
                  <Button
                    size="sm"
                    intent="secondary"
                    disabled={busy}
                    aria-label={`Share login — ${name} signs in for both debtors`}
                    onPress={() =>
                      void act(
                        (client) => client.sharePortalLogin(caseId, row.clientId),
                        `${name}’s login now answers for both debtors.`,
                      )
                    }
                  >
                    Share login
                  </Button>
                ) : null}
                {row.sharedLogin ? (
                  <Button
                    size="sm"
                    intent="secondary"
                    disabled={busy}
                    onPress={() =>
                      void act(
                        (client) => client.unsharePortalLogin(caseId),
                        'The shared login has ended.',
                      )
                    }
                  >
                    End shared login
                  </Button>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      <LiveStatus
        live={problem ? 'assertive' : 'polite'}
        tone={[styles.meta, problem ? danger : muted]}
      >
        {status}
      </LiveStatus>
    </View>
  );
}

/** Each filing role's name from intake, where intake has one. */
function namesByRole(debtors: readonly Debtor[]): Partial<Record<ClientRole, string>> {
  const names: Partial<Record<ClientRole, string>> = {};
  for (const debtor of debtors) {
    if (debtor.filing_role !== 'debtor_1' && debtor.filing_role !== 'debtor_2') continue;
    const name = personName(debtor.name);
    if (name !== null) names[debtor.filing_role] = name;
  }
  return names;
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  body: { fontSize: fontSizes.body, lineHeight: fontSizes.body * 1.5 },
  head: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, minHeight: 36 },
  meta: { fontSize: fontSizes.label, lineHeight: fontSizes.label * 1.5 },
  name: { flexShrink: 1, fontSize: fontSizes.body, fontWeight: '500' },
  panel: { gap: 0 },
  row: { borderBottomWidth: 0.5, paddingVertical: spacing.sm },
});
