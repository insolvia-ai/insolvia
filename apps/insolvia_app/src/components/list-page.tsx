import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme';

import { Heading } from './heading';

/**
 * The top of a list screen (Cases, Clients): the title with the screen's one
 * primary action on the same line, as Linear's view header. One component so
 * the two screens cannot drift apart again.
 */
export function ListHeader({
  title,
  action,
}: {
  readonly title: string;
  readonly action?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <Heading level={1}>{title}</Heading>
      {action}
    </View>
  );
}

/**
 * The row under it: view tabs on the left, search and counts on the right.
 * Put it inside the screen's `Tabs.Root` so the tabs keep their context.
 */
export function ListToolbar({
  start,
  end,
}: {
  readonly start: ReactNode;
  readonly end?: ReactNode;
}) {
  return (
    <View style={styles.toolbar}>
      {start}
      {end === undefined ? null : <View style={styles.end}>{end}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  end: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, marginLeft: 'auto' },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  toolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
});
