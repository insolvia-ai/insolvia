import { colors, radii, spacing, typography as baseTypography } from '@insolvia-ai/tokens';

/** WCAG relative-contrast, so a colour pairing can be asserted rather than eyeballed. */
function contrast(a: string, b: string): number {
  const channel = (h: string, i: number) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) =>
    0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
  // Destructuring a sorted array gives `number | undefined` under
  // noUncheckedIndexedAccess; Math.max/min say the same thing without it.
  const one = luminance(a);
  const two = luminance(b);
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

import { contentMaxWidth, fontSizes, themeFor } from '@/theme';
import { brandColors, brandFonts, brandRadii } from '@/theme/brand-colors';

/**
 * Theme wiring.
 *
 * Both schemes are asserted rather than just the default one: a dark theme that
 * is declared but never actually reachable looks identical to a correct one until
 * someone opens the app in dark mode.
 */
describe('themeFor', () => {
  /**
   * The brand states NO colour: from tokens 0.6.0 the package's default theme
   * IS the look Insolvia adopted, so `brand/colors.json` is empty on purpose
   * and every role falls through to the package — including the contrast
   * fixes it makes in later releases. A colour creeping back into the brand
   * file has to be a deliberate difference, and this is where that shows.
   */
  it.each(['light', 'dark'] as const)('takes every colour from the package in %s', (scheme) => {
    expect(brandColors[scheme]).toEqual({});
    expect(themeFor(scheme).colors).toEqual(colors[scheme]);
  });

  it.each(['light', 'dark'] as const)('keeps dangerText readable on danger in %s', (scheme) => {
    // Re-checked here rather than trusted, because Field.Error and every
    // destructive button paint this pairing; a brand override of either
    // half would have to keep it clear of 4.5:1.
    const theme = themeFor(scheme);
    expect(contrast(theme.colors.dangerText, theme.colors.danger)).toBeGreaterThanOrEqual(4.5);
  });

  it('resolves an absent scheme to light rather than throwing', () => {
    // `useColorScheme()` returns null when the platform has no preference.
    expect(themeFor(null).scheme).toBe('light');
    expect(themeFor(undefined).scheme).toBe('light');
  });

  it('gives the two schemes genuinely different colors', () => {
    const light = themeFor('light');
    const dark = themeFor('dark');

    expect(light.colors.bg).not.toBe(dark.colors.bg);
    expect(light.colors.ink).not.toBe(dark.colors.ink);
  });

  it('passes spacing through untouched — the brand states no opinion on it', () => {
    expect(themeFor('dark').spacing).toBe(spacing);
  });

  it.each(['light', 'dark'] as const)('states the corners, identically in %s', (scheme) => {
    // `brand/radii.json` states every step (the generator requires it); a
    // corner does not depend on the light level.
    expect(themeFor(scheme).radii).toMatchObject(brandRadii);
    expect(themeFor('light').radii).toEqual(themeFor('dark').radii);
  });

  it('leaves pill alone, because the package refuses to theme it', () => {
    // `nativeRadiiWith` drops a `pill` override — the leaves that draw a
    // capsule compute their own — so stating one would be honoured by nothing.
    expect(themeFor('light').radii.pill).toBe(radii.pill);
    expect(brandRadii).not.toHaveProperty('pill');
  });
});

describe('the type scale', () => {
  it('is ordered, so a smaller role never renders larger', () => {
    expect(fontSizes.caption).toBeLessThan(fontSizes.label);
    expect(fontSizes.label).toBeLessThan(fontSizes.body);
    // Equal on purpose: Linear's section heading is body-sized and stands
    // out by weight (600) and the space above it, not by size.
    expect(fontSizes.body).toBeLessThanOrEqual(fontSizes.section);
    expect(fontSizes.section).toBeLessThan(fontSizes.display);
  });
});

describe('the content column', () => {
  it('is capped, so text does not stretch across a desktop-width window', () => {
    // The cap itself is the property that matters — asserting the rendered
    // width at a desktop resolution would only re-measure it.
    expect(contentMaxWidth).toBeLessThan(1200);
  });
});

/**
 * The type families.
 *
 * They have their own describe because they reach the screen through TWO seams
 * that nothing else connects: this app's `themeFor`, which its own components
 * read, and `ThemeProvider`'s `fonts`, which the design system's native leaves
 * read. Stating a family in only one renders Insolvia's headings over the
 * package's system-sans buttons and badges, which looks like a half-finished
 * load rather than a bug — see `preference.tsx`.
 */
describe('the brand type families', () => {
  it.each(['light', 'dark'] as const)('states all four families in %s', (scheme) => {
    expect(themeFor(scheme).typography).toEqual(brandFonts);
  });

  it('does not vary the families by scheme', () => {
    // Colours flip; typefaces do not. A brand that shipped two would be a bug
    // nothing else here would catch.
    expect(themeFor('light').typography).toEqual(themeFor('dark').typography);
  });

  it.each(['heading', 'body', 'mono', 'wordmark'] as const)(
    'ends the %s stack in a real generic',
    (role) => {
      // A face that fails to load must still resolve to SOMETHING chosen,
      // rather than to whatever the browser defaults to. The rule is that the
      // stack names a generic, not that it names the package's — the package
      // has no `wordmark` role at all.
      const generic = brandFonts[role].slice(brandFonts[role].lastIndexOf(',') + 1).trim();
      expect(['serif', 'sans-serif', 'monospace']).toContain(generic);
    },
  );

  it('sets the UI and the wordmark in one sans', () => {
    // The decision brand/fonts.json makes, pinned: headings, body and the
    // wordmark are one family, so a second face creeping into any of them is
    // the regression this catches.
    expect(brandFonts.heading).toBe(brandFonts.body);
    expect(brandFonts.wordmark).toBe(brandFonts.body);
    expect(brandFonts.body.endsWith('sans-serif')).toBe(true);
  });

  it('names a real family before the fallbacks', () => {
    // Guards the case where a stack is edited down to only generics, which
    // would typecheck, pass every other assertion here, and quietly un-brand
    // the app.
    // `mono` is the one family Insolvia still states over the package
    // (IBM Plex Mono over the platform mono); heading and body are the
    // package's own Inter.
    expect(brandFonts.mono).not.toBe(baseTypography.mono);
    for (const role of ['heading', 'body', 'mono', 'wordmark'] as const) {
      expect(brandFonts[role].split(',')[0]?.trim()).not.toMatch(/^(ui-|system-)/);
    }
  });
});
