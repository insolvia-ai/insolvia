import { permits } from '@insolvia-ai/api-client';
import type { CalendarEvent, FirmMembership } from '@insolvia-ai/api-client';
import { Select, Tabs } from '@insolvia-ai/design-system';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useApi } from '@/api/use-api';
import { Section, SectionLink, SectionNote } from '@/components/section';
import { addDays, formatTime, today } from '@/screens/calendar/dates';
import { fontSizes, spacing, useTheme } from '@/theme';

type Scope = 'mine' | 'firm';

const SCOPE_OPTIONS = [
  { value: 'mine', label: 'Assigned to me' },
  { value: 'firm', label: 'Firm-wide' },
] as const;

type Tab = 'today' | 'tomorrow' | 'week';

const TABS: readonly { readonly value: Tab; readonly label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'week', label: 'This week' },
];

/** The `from`/`to` window a tab covers, anchored on the reader's local today. */
function windowFor(tab: Tab): { from: string; to: string } {
  const now = today();
  if (tab === 'today') return { from: now, to: now };
  if (tab === 'tomorrow') {
    const tomorrow = addDays(now, 1);
    return { from: tomorrow, to: tomorrow };
  }
  return { from: now, to: addDays(now, 6) };
}

type WindowState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly events: readonly CalendarEvent[] }
  | { readonly kind: 'error'; readonly message: string };

/**
 * The dashboard's events card (issue 14.7 / #359): `GET /v1/calendar`, over
 * three short windows rather than the calendar screen's day/week/month/agenda
 * — a dashboard card previews, it does not navigate a whole month. The
 * firm-wide/assigned-to-me toggle is the same `attendee=me` narrowing the
 * calendar screen's own picker uses, defaulting to "assigned to me". A
 * generated deadline shows its rule citation, exactly as the calendar screen
 * prints it.
 */
export function EventsCard({ membership }: { membership: FirmMembership }) {
  const theme = useTheme();
  const router = useRouter();
  const { call } = useApi();

  const [scope, setScope] = useState<Scope>('mine');
  const [tab, setTab] = useState<Tab>('today');
  const [window, setWindow] = useState<WindowState>({ kind: 'loading' });

  const mayView = permits(membership.permissions.events, 'view_only');

  const load = useCallback(async () => {
    setWindow({ kind: 'loading' });
    const { from, to } = windowFor(tab);
    try {
      const result = await call((client) =>
        client.getCalendar({ from, to, attendee: scope === 'mine' ? 'me' : undefined }),
      );
      if (result.ok) setWindow({ kind: 'ready', events: result.value.events });
    } catch {
      setWindow({ kind: 'error', message: 'Could not load the calendar.' });
    }
  }, [call, scope, tab]);

  useEffect(() => {
    if (mayView) void load();
  }, [load, mayView]);

  if (!mayView) return null;

  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  const events = window.kind === 'ready' ? window.events : [];

  return (
    <Section
      title="Events"
      trailing={
        <Select
          variant="chip"
          aria-label="Whose events"
          options={[...SCOPE_OPTIONS]}
          value={scope}
          onValueChange={(next) => setScope(next as Scope)}
        />
      }
    >
      <Tabs.Root
        defaultValue="today"
        value={tab}
        onValueChange={(next) => setTab(next as Tab)}
        aria-label="Which window"
      >
        <Tabs.List style={styles.tabs}>
          {TABS.map((option) => (
            <Tabs.Tab key={option.value} value={option.value}>
              {option.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.Root>

      {window.kind !== 'ready' ? (
        <SectionNote live={window.kind === 'error' ? 'assertive' : 'polite'}>
          {window.kind === 'loading' ? 'Loading…' : window.message}
        </SectionNote>
      ) : events.length === 0 ? (
        <SectionNote>Nothing scheduled.</SectionNote>
      ) : (
        <View role="list" style={styles.list}>
          {events.map((event) => {
            const linked = event.case_id !== undefined;
            const time = formatTime(event) ?? 'All day';
            const meta = [time, event.rule_citation].filter(
              (part): part is string => part !== null && part !== undefined,
            );
            return (
              <Pressable
                key={event.id}
                role="listitem"
                accessibilityRole={linked ? 'link' : 'text'}
                aria-label={linked ? `${event.title} — open the case` : event.title}
                disabled={!linked}
                onPress={() => {
                  if (event.case_id !== undefined) router.push(`/cases/${event.case_id}`);
                }}
                style={styles.row}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.rowTitle,
                    { color: theme.colors.ink, fontFamily: theme.typography.body },
                  ]}
                >
                  {event.title}
                </Text>
                <Text style={[styles.rowMeta, muted]}>{meta.join(' · ')}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <SectionLink href="/calendar">Open the calendar</SectionLink>
    </Section>
  );
}

const styles = StyleSheet.create({
  list: {},
  // Linear's row: 36dp, one line, no rule — title left, details right.
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    minHeight: 36,
  },
  rowMeta: { flexShrink: 0, fontSize: fontSizes.caption },
  rowTitle: { flex: 1, fontSize: fontSizes.label, fontWeight: '500', minWidth: 0 },
  tabs: { marginBottom: spacing.xs },
});
