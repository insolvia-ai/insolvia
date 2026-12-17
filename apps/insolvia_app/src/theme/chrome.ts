import type { ColorScheme } from '@insolvia-ai/tokens';

import { useTheme } from './theme';

/**
 * The colours of the CHROME — the sidenav, the portal's band and the status
 * strip under the panel.
 *
 * The chrome FOLLOWS THE SCHEME: it is the active scheme's palette with `bg`
 * swapped for `canvas`, the design system's ground for a sidenav — darker than
 * the content panel in dark mode, greyer than it in light. The content sits in
 * an inset panel on `bg` (see AppShell), so the two read as frame and page.
 *
 * A hook rather than a constant because the scheme is only known at render
 * time; anything drawn on the chrome reads its colours here, at render.
 */
export function useChromeColors(): ColorScheme {
  const theme = useTheme();
  return { ...theme.colors, bg: theme.colors.canvas };
}
