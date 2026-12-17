import { Link } from 'expo-router';
import type { Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import type { HeadingLevel } from '@/components/heading';
import { fontSizes, spacing, useCardSurface, useTheme } from '@/theme';

/**
 * A block of a page as Linear draws one on its content panel: a card on the
 * `raised` fill with a ring and a soft shadow (`useCardSurface`), never an
 * outlined box in the panel's own colour. The title and any filter share one
 * header row; the content follows with no rule between.
 */
export function Section({
  title,
  level = 2,
  trailing,
  children,
}: {
  readonly title: string;
  readonly level?: HeadingLevel;
  /** The header's right side: a filter, a count. */
  readonly trailing?: ReactNode;
  readonly children?: ReactNode;
}) {
  const card = useCardSurface();
  return (
    <View style={[styles.section, card]}>
      <View style={styles.bar}>
        <Heading level={level} size="body" style={styles.title}>
          {title}
        </Heading>
        {trailing}
      </View>
      {children}
    </View>
  );
}

/** A quiet line under a section's header: empty, loading or error text. */
export function SectionNote({
  children,
  live,
}: {
  readonly children: ReactNode;
  readonly live?: 'polite' | 'assertive';
}) {
  const theme = useTheme();
  return (
    <Text
      aria-live={live}
      style={[styles.note, { color: theme.colors.muted, fontFamily: theme.typography.body }]}
    >
      {children}
    </Text>
  );
}

/** "See all …": a muted row-height link, as Linear's — never a blue one. */
export function SectionLink({
  href,
  children,
}: {
  readonly href: Href;
  readonly children: string;
}) {
  const theme = useTheme();
  return (
    <Link
      href={href}
      style={[styles.link, { color: theme.colors.muted, fontFamily: theme.typography.body }]}
    >
      {children}
    </Link>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    minHeight: 32,
  },
  // 36dp: the row height, and above WCAG 2.5.8's 24dp target floor.
  link: { fontSize: fontSizes.label, fontWeight: '500', lineHeight: 36 },
  note: { fontSize: fontSizes.label, lineHeight: 20, paddingVertical: spacing.xs },
  // Linear's tile: 12dp in from its edge (16 here: these hold rows, not a blurb).
  section: { gap: spacing.xs, padding: spacing.md },
  title: { fontSize: fontSizes.label, fontWeight: '500', lineHeight: 18 },
});
