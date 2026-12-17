import { ApiException } from '@insolvia-ai/api-client';
import type { ClientPortal, FirmClient } from '@insolvia-ai/api-client';
import { AlertDialog, Badge, Button } from '@insolvia-ai/design-system';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { badgeInRow } from '@/components/badge-in-row';
import { useApi } from '@/api/use-api';
import { PORTAL_STATUS_INTENT, PORTAL_STATUS_LABEL, serverMessage } from '@/components/case-status';
import { displayName } from '@/components/client-names';
import { Heading } from '@/components/heading';
import { LiveStatus } from '@/components/live-status';
import { fontSizes, spacing, useTheme } from '@/theme';

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly portal: ClientPortal['portal'] }
  | { readonly kind: 'error' };

type Verb = 'invite' | 'resend' | 'revoke';

const DONE: Readonly<Record<Verb, string>> = {
  invite: 'Invitation sent.',
  resend: 'Invitation sent again.',
  revoke: 'Portal access revoked.',
};

/**
 * The client's portal access, on their record (#502): one login per client
 * per firm, reaching every case they are a debtor on unless a case hides it.
 *
 * Invite takes no input — the address is the record's — so a missing email
 * or a client with no case is the server's 400, said as it says it. Once
 * invited, the login keeps its address: when the record's email changes,
 * the section says which address the login uses, and moving it is revoke
 * then invite again. Revoking asks first; it ends access to every case.
 */
export function ClientPortalAccess({
  client,
  mayEdit,
}: {
  client: FirmClient;
  /** `client_portal` at `add_edit`; reading needs `view_only`, checked by the caller. */
  mayEdit: boolean;
}) {
  const theme = useTheme();
  const { call } = useApi();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await call((api) => api.getClientPortal(client.id));
      if (result.ok) setState({ kind: 'ready', portal: result.value.portal });
    } catch {
      setState({ kind: 'error' });
    }
  }, [call, client.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (verb: Verb) => {
    setConfirmRevoke(false);
    setBusy(true);
    setProblem(false);
    setStatus('');
    try {
      const result = await call((api) =>
        verb === 'invite'
          ? api.invitePortalClient(client.id)
          : verb === 'resend'
            ? api.resendPortalInvitation(client.id)
            : api.revokePortalClient(client.id),
      );
      if (result.ok) {
        setState({ kind: 'ready', portal: result.value.portal });
        setStatus(DONE[verb]);
      }
    } catch (cause) {
      setProblem(true);
      setStatus(
        cause instanceof ApiException
          ? serverMessage(cause, 'That could not be done.')
          : 'Could not reach Insolvia. Try again.',
      );
      // A 409 can mean the access changed elsewhere; show what is true now.
      void load();
    } finally {
      setBusy(false);
    }
  };

  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  const danger = { color: theme.colors.danger, fontFamily: theme.typography.body };

  if (state.kind !== 'ready') {
    return (
      <>
        <Heading level={2}>Client portal</Heading>
        <LiveStatus
          live={state.kind === 'error' ? 'assertive' : 'polite'}
          tone={[styles.body, state.kind === 'error' ? danger : muted]}
        >
          {state.kind === 'error'
            ? 'Could not load their portal access.'
            : 'Loading their portal access…'}
        </LiveStatus>
      </>
    );
  }

  const { portal } = state;
  const key = portal?.status ?? 'none';
  const live = portal !== null && portal.status !== 'revoked';
  const emailMoved =
    portal !== null && live && client.email != null && client.email !== portal.email;
  const archived = client.status === 'archived';

  return (
    <>
      <Heading level={2}>Client portal</Heading>
      <View style={styles.row}>
        <Badge style={badgeInRow} intent={PORTAL_STATUS_INTENT[key]} size="sm">
          {PORTAL_STATUS_LABEL[key]}
        </Badge>
        <Text style={[styles.body, muted]}>
          {portal === null
            ? 'They have not been invited to the client portal.'
            : portal.status === 'revoked'
              ? `Their access was revoked. The login was ${portal.email}.`
              : portal.status === 'invited'
                ? `Invited at ${portal.email}; they have not signed in yet.`
                : `They sign in as ${portal.email}.`}
        </Text>
      </View>
      {emailMoved ? (
        <Text style={[styles.body, muted]}>
          {`Portal login uses ${portal.email}, not the email on this record. To move it, revoke access and invite them again.`}
        </Text>
      ) : null}
      {mayEdit && !archived ? (
        <View style={styles.row}>
          {live ? null : (
            <Button size="sm" disabled={busy} onPress={() => void act('invite')}>
              {portal === null ? 'Invite to the portal' : 'Invite again'}
            </Button>
          )}
          {portal?.status === 'invited' ? (
            <Button size="sm" intent="secondary" disabled={busy} onPress={() => void act('resend')}>
              Re-send invitation
            </Button>
          ) : null}
          {live ? (
            <Button
              size="sm"
              intent="secondary"
              disabled={busy}
              onPress={() => setConfirmRevoke(true)}
            >
              Revoke access
            </Button>
          ) : null}
        </View>
      ) : null}
      <LiveStatus
        live={problem ? 'assertive' : 'polite'}
        tone={[styles.status, problem ? danger : muted]}
      >
        {status}
      </LiveStatus>

      <AlertDialog.Root
        open={confirmRevoke}
        onOpenChange={(next) => {
          if (!next) setConfirmRevoke(false);
        }}
      >
        <AlertDialog.Popup>
          <AlertDialog.Title>{`Revoke ${displayName(client)}’s portal access?`}</AlertDialog.Title>
          <AlertDialog.Description>
            They can no longer sign in to any of their cases. What they already answered and
            uploaded stays with the firm. You can invite them again later.
          </AlertDialog.Description>
          <View style={styles.dialogActions}>
            <Button size="sm" onPress={() => void act('revoke')}>
              Revoke access
            </Button>
            <AlertDialog.Close>Cancel</AlertDialog.Close>
          </View>
        </AlertDialog.Popup>
      </AlertDialog.Root>
    </>
  );
}

const styles = StyleSheet.create({
  body: { flexShrink: 1, fontSize: fontSizes.body, lineHeight: 24 },
  dialogActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  row: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  status: { fontSize: fontSizes.label },
});
