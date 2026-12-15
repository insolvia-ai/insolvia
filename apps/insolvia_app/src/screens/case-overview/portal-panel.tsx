import type { ClientRole, Debtor, PortalClient, PortalClientStatus } from '@insolvia-ai/api-client';
import { Badge } from '@insolvia-ai/design-system';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useApi } from '@/api/use-api';
import { personName } from '@/components/case-shell';
import { fontSizes, spacing, useTheme } from '@/theme';

/**
 * The firm side of the client portal, on the case overview (ADR 0023): each
 * debtor of this case, the portal login of the client record they name, and
 * this case's own facts — hidden from that client, or one shared login.
 *
 * READ-ONLY since #501. Portal access belongs to the CLIENT record now, not
 * the case, so inviting, re-sending and revoking move to the client's page,
 * and hiding a case or setting a shared login get their own controls here —
 * both arrive with #502. The panel says so rather than offering a form the
 * API no longer has.
 *
 * Rendered only for a caller who holds `client_portal` at all (the overview
 * decides, from the same `permits` courtesy every gated surface uses); the API
 * re-checks every call regardless.
 */
export interface PortalPanelProps {
  readonly caseId: string;
  readonly debtors: readonly Debtor[];
}

type ListState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly clients: readonly PortalClient[] }
  | { readonly kind: 'error' };

const STATUS_LABEL: Record<PortalClientStatus, string> = {
  invited: 'Invited',
  active: 'Active',
  revoked: 'Revoked',
};

const STATUS_INTENT = {
  invited: 'warning',
  active: 'success',
  revoked: 'neutral',
} as const satisfies Record<PortalClientStatus, 'warning' | 'success' | 'neutral'>;

const ROLE_FALLBACK: Record<ClientRole, string> = {
  debtor_1: 'Debtor 1',
  debtor_2: 'Debtor 2',
};

export function PortalPanel({ caseId, debtors }: PortalPanelProps) {
  const theme = useTheme();
  const { call } = useApi();
  const [list, setList] = useState<ListState>({ kind: 'loading' });

  const debtorNames = namesByRole(debtors);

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

  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  const ink = { color: theme.colors.ink, fontFamily: theme.typography.body };

  return (
    <View style={styles.panel}>
      {list.kind === 'loading' ? (
        <Text style={[styles.body, muted]}>Loading this case&apos;s portal access…</Text>
      ) : list.kind === 'error' ? (
        <Text style={[styles.body, muted]}>
          Could not load this case&apos;s portal access. Reload the page to try again.
        </Text>
      ) : list.clients.length === 0 ? (
        <Text style={[styles.body, muted]}>
          This case has no debtor linked to a client record yet.
        </Text>
      ) : (
        <View style={styles.rows}>
          {list.clients.map((client) => (
            <View
              key={client.filingRole}
              style={[styles.row, { borderBottomColor: theme.colors.line }]}
            >
              <View style={styles.who}>
                <Text style={[styles.name, ink]}>
                  {debtorNames[client.filingRole] ?? ROLE_FALLBACK[client.filingRole]}
                </Text>
                <Text style={[styles.meta, muted]} numberOfLines={1}>
                  {[
                    client.portal?.email ?? 'No portal login',
                    client.hidden ? 'case hidden from them' : null,
                    client.sharedLogin ? 'shared login for both debtors' : null,
                  ]
                    .filter((part) => part !== null)
                    .join(' · ')}
                </Text>
              </View>
              {client.portal === null ? (
                <Badge intent="neutral">Not invited</Badge>
              ) : (
                <Badge intent={STATUS_INTENT[client.portal.status]}>
                  {STATUS_LABEL[client.portal.status]}
                </Badge>
              )}
            </View>
          ))}
        </View>
      )}

      <Text style={[styles.body, muted]}>
        Portal access now belongs to the client, not the case: one login opens every case of theirs.
        Inviting, re-sending and revoking move to the client&apos;s page.
      </Text>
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
  body: {
    fontSize: fontSizes.body,
    lineHeight: fontSizes.body * 1.5,
  },
  meta: {
    fontSize: fontSizes.label,
    lineHeight: fontSizes.label * 1.5,
  },
  name: {
    fontSize: fontSizes.body,
    fontWeight: '600',
  },
  panel: {
    gap: spacing.sm,
  },
  row: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  rows: {
    gap: 0,
  },
  who: {
    flexBasis: 200,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
});
