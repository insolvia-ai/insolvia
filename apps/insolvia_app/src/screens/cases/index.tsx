import { permits } from '@insolvia-ai/api-client';
import type { Case, FirmColleague } from '@insolvia-ai/api-client';
import { Button, List, Tabs } from '@insolvia-ai/design-system';
import { Link, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useMembership } from '@/api/me';
import { useApi } from '@/api/use-api';
import { AppShell } from '@/components/app-shell';
import { CASE_STATUS_LABEL } from '@/components/case-status';
import { Heading } from '@/components/heading';
import { fontSizes, spacing, useTheme, workspaceMaxWidth } from '@/theme';

/** Which list: the working list, or the archive (issue #355). */
type CaseView = 'working' | 'archived';

type ListState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly cases: readonly Case[] }
  | { readonly kind: 'error'; readonly message: string };

/**
 * `/cases` — the cases the caller may see, and the way to open another.
 *
 * The form that opens a case used to live here (issue 8.3, then #411's
 * minimal client picker). It moved to `/cases/new` when a case became
 * something opened FOR A CLIENT (ADR 0022 / #354): a client's record and
 * "Add client" start cases too, and a form reached from three places is a
 * page, not a panel on one of them. "New case" is the way in from here.
 *
 * TWO VIEWS (issue #355): the working list, and the archive — the cases the
 * firm has put away, which leave the default list and never the firm's
 * records. The API holds the two apart (`listCases({ archived })`); a deleted
 * case is in neither.
 */
export function Cases() {
  const theme = useTheme();
  const router = useRouter();
  const { call } = useApi();
  const membership = useMembership();

  const [view, setView] = useState<CaseView>('working');
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  // Subject -> name, so `createdBy` renders as a colleague rather than a uuid.
  // Loaded once and separately from the cases: it fails independently, and a
  // directory this screen could not fetch should cost names, not the list.
  const [colleagues, setColleagues] = useState<readonly FirmColleague[]>([]);

  const load = useCallback(async () => {
    try {
      setList({ kind: 'loading' });
      const result = await call((client) => client.listCases({ archived: view === 'archived' }));
      if (result.ok) {
        setList({ kind: 'ready', cases: result.value.cases });
      }
      // !ok means the session ended and useApi already navigated; leaving the
      // screen in `loading` is correct — it is about to unmount.
    } catch {
      setList({ kind: 'error', message: 'Could not load your cases.' });
    }
  }, [call, view]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const loadDirectory = async () => {
      try {
        const result = await call((client) => client.listFirmDirectory());
        if (result.ok) {
          setColleagues(result.value);
        }
      } catch {
        // Names are a nicety here; the list is not. Falling back to the
        // subject is worse than a name and much better than an error screen
        // over a case list that loaded perfectly.
      }
    };
    void loadDirectory();
  }, [call]);

  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  // A courtesy, never a control: hidden only when the membership is KNOWN not
  // to permit it. `/cases/new` says so itself, and the API refuses regardless.
  const mayOpen = membership == null || permits(membership.permissions.cases, 'add_edit');

  return (
    // A list, so the workspace width: Linear's lists run the panel's width.
    <AppShell maxContentWidth={workspaceMaxWidth}>
      <Heading level={1}>Your cases</Heading>

      {mayOpen ? (
        <View style={styles.actions}>
          {/* size="sm" (32dp): Linear's compact button, above the
              WCAG 2.5.8 24dp target-size floor. */}
          <Button size="sm" onPress={() => router.push('/cases/new')}>
            New case
          </Button>
        </View>
      ) : null}

      {/* Linear's view tabs: which slice of one list, so `Tabs`, not toggles. */}
      <Tabs.Root
        value={view}
        defaultValue="working"
        onValueChange={(next) => setView(next as CaseView)}
      >
        <Tabs.List aria-label="Show cases" style={styles.tabs}>
          <Tabs.Tab value="working">Working</Tabs.Tab>
          <Tabs.Tab value="archived">Archived</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value={view}>
          {list.kind === 'ready' ? (
            <CaseList cases={list.cases} colleagues={colleagues} archived={view === 'archived'} />
          ) : (
            <Text
              aria-live={list.kind === 'error' ? 'assertive' : 'polite'}
              style={[styles.body, muted]}
            >
              {list.kind === 'loading' ? 'Loading your cases…' : list.message}
            </Text>
          )}
        </Tabs.Panel>
      </Tabs.Root>
    </AppShell>
  );
}

function CaseList({
  cases,
  colleagues,
  archived,
}: {
  cases: readonly Case[];
  colleagues: readonly FirmColleague[];
  archived: boolean;
}) {
  const theme = useTheme();
  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  // A subject the directory does not carry still renders — as the subject. A
  // case opened by somebody since removed from the firm is history, and hiding
  // who opened it would be a worse answer than an unfamiliar id.
  const openedBy = (subject: string) =>
    colleagues.find((colleague) => colleague.subject === subject)?.displayName ?? subject;

  if (cases.length === 0) {
    return (
      <Text style={[styles.body, muted]}>
        {archived
          ? 'No archived cases. A case archived from its overview appears here.'
          : 'No cases yet. Choose “New case” to open one.'}
      </Text>
    );
  }

  // Linear's list: one group per status, in lifecycle order, each a header bar
  // with a count over 36dp rows that never wrap.
  const groups = STATUS_ORDER.map((status) => ({
    status,
    items: cases.filter((item) => item.status === status),
  })).filter((group) => group.items.length > 0);

  return (
    <List.Root>
      {groups.map((group) => (
        <List.Group
          key={group.status}
          label={CASE_STATUS_LABEL[group.status]}
          count={group.items.length}
        >
          {group.items.map((item) => (
            <List.Item key={item.id}>
              {/*
                The row's ONE link, a real `<a href>` so middle-click and
                open-in-new-tab work; its accessible name carries the case
                (WCAG 2.4.4) and starts with the visible text (2.5.3).
              */}
              <Link
                href={`/cases/${item.id}`}
                aria-label={`Chapter ${item.chapter} case in ${item.district}, opened ${item.createdAt.slice(0, 10)} by ${openedBy(item.createdBy)}`}
                numberOfLines={1}
                style={[
                  styles.caseLink,
                  { color: theme.colors.ink, fontFamily: theme.typography.body },
                ]}
              >
                Chapter {item.chapter} · {item.district}
              </Link>
              <List.Trailing>
                <List.Meta>
                  {item.createdAt.slice(0, 10)} · {openedBy(item.createdBy)}
                </List.Meta>
              </List.Trailing>
            </List.Item>
          ))}
        </List.Group>
      ))}
    </List.Root>
  );
}

/** The lifecycle, in the order a case moves through it. */
const STATUS_ORDER: readonly Case['status'][] = [
  'intake',
  'ready_to_file',
  'filed',
  'discharged',
  'dismissed',
  'closed',
];

const styles = StyleSheet.create({
  tabs: { marginBottom: spacing.md },
  actions: {
    flexDirection: 'row',
    marginTop: spacing.xs,
  },
  body: {
    fontSize: fontSizes.body,
    lineHeight: fontSizes.body * 1.5,
  },
  caseLink: {
    flex: 1,
    fontSize: fontSizes.label,
    // Linear's row title: 13/500 in ink — a row, not a blue link.
    fontWeight: '500',
    // The row's 36dp, so the whole row height is the link's target.
    lineHeight: 36,
    minWidth: 0,
  },
});
