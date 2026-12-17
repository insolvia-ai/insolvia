import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';

import { fontSizes } from '@/theme';

/**
 * An always-present live region that takes NO SPACE while it is empty.
 *
 * A screen keeps one per urgency mounted from the start so a later message
 * is announced (a region inserted with its text already in it often is not).
 * But a page column spaces its children with a `gap`, and an empty region
 * reserving a line used to add a line plus two gaps of nothing above the
 * actions — about 70px on a screen with two. Empty, it is taken out of the
 * flow (`position: absolute`), which a `gap` skips; with text, it flows.
 */
export function LiveStatus({
  live,
  tone,
  children,
}: {
  readonly live: 'polite' | 'assertive';
  /** The colour and family: the screen's `muted` or `danger` object. */
  readonly tone: StyleProp<TextStyle>;
  readonly children?: ReactNode;
}) {
  const empty = children === undefined || children === null || children === '';
  return (
    <Text aria-live={live} style={[styles.text, tone, empty && styles.empty]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  empty: { height: 1, overflow: 'hidden', position: 'absolute', width: 1 },
  text: { fontSize: fontSizes.label, lineHeight: 20 },
});
