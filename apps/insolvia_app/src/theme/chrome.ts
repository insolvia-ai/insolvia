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

/**
 * A card ON the content panel, as Linear draws one (measured from its
 * automation tiles): the `raised` fill — lighter than the panel in dark,
 * white on the grey panel in light — no border, a 0.5px ring and a soft drop
 * shadow. `borderWidth: 0` so it overrides a style that still states one.
 */
export function useCardSurface() {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';
  return {
    backgroundColor: theme.colors.raised,
    borderRadius: theme.radii.lg,
    borderWidth: 0,
    boxShadow: dark
      ? '0px 0px 0px 0.5px rgba(255, 255, 255, 0.083), 0px 0.5px 1px 1px rgba(0, 0, 0, 0.3)'
      : '0px 0px 0px 0.5px rgba(0, 0, 0, 0.06), 0px 0.5px 1px 1px rgba(0, 0, 0, 0.04)',
  } as const;
}
