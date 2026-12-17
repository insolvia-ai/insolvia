import { StyleSheet, Text } from 'react-native';

import { fontSizes, useChromeColors, useTheme } from '@/theme';

export interface WordmarkProps {
  /** Font size in dp. Defaults to the app header's size. */
  size?: number;
  /**
   * Drawn on the app's chrome: takes its ink and accent from
   * `useChromeColors()`, the palette the sidenav is painted from.
   */
  onChrome?: boolean;
  /**
   * The mark alone — "I." — for a place too narrow for the word, such as the
   * collapsed rail. The same face, weight and dot, so it reads as the wordmark
   * cut down rather than as a different mark; the accessible name stays the
   * full one.
   */
  compact?: boolean;
}

/**
 * The Insolvia wordmark: "Insolvia" in brand ink with an indigo accent dot.
 *
 * Themed, so it responds to light/dark and to any brand-color change. The
 * nested `Text` is what tints the dot.
 *
 * `typography.wordmark` is Inter, the UI face and the face brand/wordmark.svg
 * is cut from — one voice for the mark and the interface, as brand/fonts.json
 * records. The role stays separate so the mark can diverge without touching
 * a heading.
 *
 * Not a heading: the wordmark is the site identity, and marking it up as one
 * would put it in the document outline ahead of every page's real `<h1>`.
 */
export function Wordmark({
  size = fontSizes.wordmark,
  onChrome = false,
  compact = false,
}: WordmarkProps) {
  const theme = useTheme();
  const chrome = useChromeColors();
  const ink = onChrome ? chrome.brand : theme.colors.brand;
  const accent = onChrome ? chrome.accent : theme.colors.accent;

  return (
    <Text
      aria-label="Insolvia"
      style={[styles.base, { color: ink, fontFamily: theme.typography.wordmark, fontSize: size }]}
    >
      {compact ? 'I' : 'Insolvia'}
      <Text style={{ color: accent }}>.</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  base: {
    // 600 with slight negative tracking, the weight the marks are cut at
    // (scripts/render-brand-marks.py), so the live mark and the SVG agree.
    fontWeight: '600',
    letterSpacing: -0.3,
  },
});
