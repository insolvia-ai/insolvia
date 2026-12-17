import { StyleSheet, Text, View } from 'react-native';

import { fontSizes, useTheme } from '@/theme';

export interface TileProps {
  /** One character; anything longer is cut to its first. */
  children: string;
  /** The square's side, in dp. */
  size?: number;
}

/**
 * A letter on a small indigo square — an IDENTITY mark: the app's own "I" at
 * the head of the collapsed rail, the signed-in person's initial on the
 * account row. Linear's workspace badge: `primary` ground, `primaryText`
 * letter, the control's small corner.
 *
 * For identities only. A row's icon is an `Icon` — a line glyph — and a
 * letter in a square was tried there first: a column of monograms read as a
 * grid of badges, and "H" says less about Home than a house does.
 *
 * `accessible={false}` keeps the letter out of every accessible name; the
 * control around a tile names itself in full.
 */
export function Tile({ children, size = 24 }: TileProps) {
  const theme = useTheme();
  return (
    <View
      accessible={false}
      style={[
        styles.tile,
        {
          backgroundColor: theme.colors.primary,
          borderRadius: theme.radii.sm,
          height: size,
          width: size,
        },
      ]}
    >
      <Text
        style={[
          styles.letter,
          {
            color: theme.colors.primaryText,
            fontFamily: theme.typography.wordmark,
            // Just over half the square: a sans cap is taller for its size
            // than a serif's, and wants the air around it.
            fontSize: Math.round(size * 0.55),
            lineHeight: size,
          },
        ]}
      >
        {(children[0] ?? '').toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  letter: {
    // The wordmark's weight — see brand/fonts.json.
    fontWeight: '600',
    // The scale's caption step is the floor; the size prop overrides above.
    fontSize: fontSizes.caption,
  },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
