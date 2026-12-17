import { permits } from '@insolvia-ai/api-client';
import { Sidebar, useSidebar } from '@insolvia-ai/design-system';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link, usePathname, useRouter } from 'expo-router';
import type { ExternalPathString } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { useMembership } from '@/api/me';
import { AccountMenu } from '@/components/account-menu';
import { Icon } from '@/components/icon';
import type { IconName } from '@/components/icon';
import { Tile } from '@/components/tile';
import { Wordmark } from '@/components/wordmark';
import { appEnvironment, buildStamp, environmentInfo, marketingUrl } from '@/config/environment';
import { persistentStore, readFrom, writeTo } from '@/platform/browser';
import {
  contentMaxWidth,
  fontSizes,
  railBreakpoint,
  spacing,
  useChromeColors,
  useTheme,
} from '@/theme';

export interface AppShellProps {
  children: ReactNode;

  /** Overrides the centered column's cap. Ignored when `frame` is `workspace`. */
  maxContentWidth?: number;

  /**
   * How `main` lays its child out.
   *
   * `document` (the default) is the centered, capped, padded column every
   * reading screen wants — an account form, a questionnaire, a list.
   *
   * `workspace` hands the child the whole frame: no cap, no centering, no
   * padding. It is for a screen that carries its own chrome — today
   * {@link CaseShell}, whose case header and section strip run edge to edge
   * above content whose measure the screen chooses. Padding a workspace is
   * the child's job.
   */
  frame?: 'document' | 'workspace';
}

/**
 * The page frame every Insolvia screen sits inside: a dark navigation rail
 * down the left, and the page beside it — `main` over a footer, in one
 * scroller.
 *
 * **One nav, on the left, that opens and collapses — and it is the APP's.**
 * It used to be a top header carrying the wordmark, three links and an
 * avatar, with the case rail as a second dark column underneath it — two
 * pieces of chrome for one navigation, and a header whose right edge kept
 * growing controls. The rail holds the app now: the wordmark at the top, the
 * primary links (Home, Clients, Cases, Calendar, Firm — the gated ones only
 * for a caller whose grant permits them), and who is signed in at the
 * bottom. Collapsed, it is a 64px strip of icons over captions with the same accessible names, and the
 * choice is remembered (`insolvia.nav`) and defaults to collapsed on a narrow
 * window.
 *
 * A CASE'S SECTIONS ARE NOT HERE. They were, for a day: a group of seven
 * under the three links, which collapsed into eleven icons in a strip and
 * stopped being a nav. They belong to the case, so they sit on the case —
 * `CaseShell` puts them in a strip under the case's name at the top of the
 * page, the way a repository's tabs sit on the repository and not in the
 * site's sidebar. The rail holds only the app's sections either way.
 *
 * **The landmarks are the point.** `role="navigation"` (the rail's nav),
 * `role="main"` and `role="contentinfo"` are what react-native-web maps to
 * real `<nav>`, `<main>` and `<footer>` elements, so "skip to main content"
 * and landmark navigation work. Nothing generates them automatically — they
 * exist because this file declares them once, here, for every screen. There
 * is no `banner` any more: the wordmark lives in the nav, and a `<header>`
 * around one word would be a landmark with nothing in it.
 *
 * Note there is no `role="region"`: a `<section>` without an accessible name
 * is invalid ARIA and axe flags it. Use a heading, not a landmark, to open a
 * block.
 *
 * The rail ends with {@link AccountMenu} — the signed-in user's name, email,
 * environment, appearance and the way out, behind one row. It lives here, not
 * on each screen, so signing out is reachable from wherever the user happens
 * to be; it renders `null` when there is no session, which is what keeps this
 * frame usable on `/sign-in` and `/auth/callback`. Because of it, every
 * `AppShell` needs a `SessionProvider` above it — which
 * `src/app/_layout.tsx` guarantees.
 *
 * ## Two things this owns that look like they belong elsewhere
 *
 * **The environment is named in the footer, unconditionally.** It used to be
 * a pill in the header, arriving through an `actions` prop each screen
 * passed, which meant it vanished on every `StatusScreen` — the loading and
 * error states, which are exactly when "which environment am I on?" is worth
 * answering. The footer's build stamp is the answer that is on every page,
 * signed in or not; the account menu states it too.
 *
 * **The account menu's open state.** The design system's dropdown cannot
 * dismiss on an outside press — React Native has no document to listen to,
 * and its native leaf says so. What closes it is a full-screen press target,
 * and that target has to be a sibling of the whole page rather than of the
 * menu: inside the rail it would be clipped to the rail's own box, because
 * react-native-web gives every View `position: relative`. So the state lives
 * here, and {@link AccountMenu} is controlled.
 */
/**
 * LINEAR'S FRAME: the sidenav sits on the scheme's `canvas`, and the content
 * sits in an INSET PANEL beside it — `bg`, a 12dp corner, a hairline and a
 * soft shadow, 8dp off the window's edges — read off Linear's own `<main>`
 * (2026-12-16). Both follow the colour scheme; `useChromeColors()` owns the
 * sidenav's palette. The footer closes the panel in muted caption type.
 */

/** Where the rail remembers whether it was collapsed. */
const NAV_STORAGE_KEY = 'insolvia.nav';

/**
 * Whether the rail starts collapsed.
 *
 * The user's last choice wins; failing one, a narrow window starts collapsed
 * because 256px of rail on a 900px window leaves the page too little.
 * Read synchronously in the state initialiser, like the theme preference, so
 * the rail does not paint open and then snap shut.
 */
function initialCollapsed(width: number): boolean {
  const stored = readFrom(persistentStore(), NAV_STORAGE_KEY);
  if (stored === 'collapsed') return true;
  if (stored === 'expanded') return false;
  return width < railBreakpoint;
}

export function AppShell({
  children,
  maxContentWidth = contentMaxWidth,
  frame = 'document',
}: AppShellProps) {
  const theme = useTheme();
  const chrome = useChromeColors();
  const membership = useMembership();
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const env = environmentInfo(appEnvironment);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => initialCollapsed(width));

  // A COURTESY, never a control — the same `permits` rule the firm screen
  // documents. The value is MeProvider's session-lifetime read, so a demoted
  // admin may keep the link until they next sign in; the screen's own "an
  // administrator's job" fallback is what actually answers them, and the API
  // enforces regardless.
  const showFirmLink =
    membership != null && permits(membership.permissions.firm_administration, 'view_only');
  // The same courtesy for the calendar (issue 14.6 / #358): `events` at
  // `view_only` shows the entry, and the screen's own fallback answers a
  // colleague whose grant was withdrawn mid-session.
  const showCalendarLink =
    membership != null && permits(membership.permissions.events, 'view_only');
  // And for the client directory (ADR 0022 / #354): `clients` at `hidden` —
  // every existing row until an admin grants it — has no entry at all.
  const showClientsLink =
    membership != null && permits(membership.permissions.clients, 'view_only');

  const footerLink = [
    styles.footerLinkText,
    { color: chrome.muted, fontFamily: theme.typography.body },
  ];

  const primary: ReadonlyArray<{
    label: string;
    icon: IconName;
    href: '/' | '/clients' | '/cases' | '/calendar' | '/firm';
    show: boolean;
  }> = [
    { label: 'Home', icon: 'home', href: '/', show: true },
    // Before Cases: a person comes into the firm before any matter does, and
    // the client list is where a case is found by whose it is.
    { label: 'Clients', icon: 'users', href: '/clients', show: showClientsLink },
    { label: 'Cases', icon: 'folder', href: '/cases', show: true },
    { label: 'Calendar', icon: 'calendar', href: '/calendar', show: showCalendarLink },
    { label: 'Firm', icon: 'briefcase', href: '/firm', show: showFirmLink },
  ];

  return (
    <View style={[styles.page, { backgroundColor: chrome.bg }]}>
      {/* Above `main` in paint order, so a press anywhere on the page closes
          the menu. Hidden from assistive tech: it is a mouse affordance;
          Escape is the menu's own, at document level, with focus handed back
          to the trigger. */}
      {menuOpen ? (
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onPress={() => {
            setMenuOpen(false);
          }}
          style={styles.dismissLayer}
          // The one `testID` in the shell, and it is unavoidable: this element
          // is deliberately absent from the accessibility tree, so it has no
          // role and no name to be addressed by. Giving it one to make it
          // queryable would announce a control that does nothing for a
          // keyboard user, which is worse than a test-only handle.
          testID="account-menu-dismiss"
        />
      ) : null}

      {/* THE SIDENAV sits on the scheme's `canvas` with no border of its own:
          the inset panel's hairline is the only edge between them, as in
          Linear. Everything drawn on it takes `useChromeColors()`. */}
      <Sidebar.Root
        collapsed={collapsed}
        onCollapsedChange={(next) => {
          setCollapsed(next);
          writeTo(persistentStore(), NAV_STORAGE_KEY, next ? 'collapsed' : 'expanded');
        }}
        style={[
          styles.rail,
          // Linear's --sidebar-width when expanded; the package's own width
          // collapsed.
          collapsed ? null : styles.railExpanded,
          { backgroundColor: chrome.bg },
        ]}
      >
        {/* Expanded, the wordmark leads and the toggle sits at the far edge
              of the same row — a panel glyph, the shape of the thing it
              moves. Collapsed, the head is the mark alone — the "I" on the
              indigo tile — centred in the strip, with the toggle under it. */}
        {collapsed ? (
          <View style={styles.headCollapsed}>
            {/* Named, because collapsed this IS the wordmark: the same name
                  the expanded head announces, on the tile that stands in. */}
            <View accessible aria-label="Insolvia" role="img">
              <Tile size={32}>I</Tile>
            </View>
            <RailToggle />
          </View>
        ) : (
          <Sidebar.Head>
            <Wordmark onChrome />
            <View style={styles.headToggle}>
              <RailToggle />
            </View>
          </Sidebar.Head>
        )}

        {/* NAMED, and named something other than the package's default:
              `Sidebar.Nav` emits `role="navigation"`, a landmark, and a screen
              reader lists landmarks by name. */}
        <Sidebar.Nav label="Primary">
          {primary.map((entry) =>
            entry.show ? (
              <RailItem
                key={entry.href}
                label={entry.label}
                icon={entry.icon}
                // A section's pages are the section: `/clients/<id>` and
                // `/clients/new` light Clients. `/` is only ever itself.
                active={
                  pathname === entry.href ||
                  (entry.href !== '/' && pathname.startsWith(`${entry.href}/`))
                }
                collapsed={collapsed}
                onPress={() => {
                  router.push(entry.href);
                }}
              />
            ) : null,
          )}
        </Sidebar.Nav>

        {/* The package's footer pads its own edge and a row inside pads
              again; dropping the footer's pad lands the account row on the
              rail's one left edge, with every item above it. */}
        <Sidebar.Footer style={styles.railFooter}>
          <AccountMenu open={menuOpen} onOpenChange={setMenuOpen} collapsed={collapsed} />
        </Sidebar.Footer>
      </Sidebar.Root>

      {/* THE PANEL AND THE STATUS STRIP, stacked beside the rail. The panel
          is the one scroller and holds `main` alone; the footer is NOT in it.
          As in Linear, the only chrome below the content is a thin strip on
          the canvas under the panel — here the two outbound links and the
          build stamp — so it never scrolls away and never reads as page.
          `main` and `contentinfo` stay sibling landmarks. */}
      <View style={styles.column}>
        <ScrollView
          style={[
            styles.scrollerFrame,
            {
              backgroundColor: theme.colors.bg,
              borderColor: theme.colors.line,
              borderRadius: theme.radii.lg,
              // Linear's panel shadow: lch(0 0 0 / 0.3) in dark; a light
              // scheme needs a tenth of that to read as the same lift.
              boxShadow: `0px 0.5px 1px 1px rgba(0, 0, 0, ${theme.scheme === 'dark' ? 0.3 : 0.04})`,
            },
          ]}
          contentContainerStyle={styles.scroller}
        >
          <View
            role="main"
            style={
              frame === 'workspace'
                ? styles.workspaceContent
                : [styles.mainContent, { maxWidth: maxContentWidth }]
            }
          >
            {children}
          </View>
        </ScrollView>

        <View role="contentinfo" style={styles.footer}>
          {/* expo-router `Link`s rather than the design system's `Footer.Link`:
              that part is a Pressable with `accessibilityRole="link"`, which
              react-native-web renders as `<div role="link">` — no href, so no
              middle-click and no open-in-new-tab. These leave the app, so a
              real anchor matters more than the shared styling.

              THE CASTS ARE LOAD-BEARING. `Href` is expo-router's union of this
              app's OWN routes, generated only by the dev server, so an absolute
              marketing URL can never be a member; `ExternalPathString` is the
              arm expo-router provides to say so. */}
          <Link href={`${marketingUrl(env.name)}/privacy` as ExternalPathString} style={footerLink}>
            Privacy
          </Link>
          <Link href={marketingUrl(env.name) as ExternalPathString} style={footerLink}>
            Get help
          </Link>
          {/* THE BUILD STAMP: what a customer reads back over a call — which
              environment they are on, and exactly which bundle. Pushed to the
              strip's far edge, where Linear keeps its own status items. */}
          <Text
            numberOfLines={1}
            style={[styles.footerText, { color: chrome.muted, fontFamily: theme.typography.body }]}
          >
            © 2026 Insolvia · {env.label} · {env.host} · {buildStamp}
          </Text>
        </View>
      </View>
    </View>
  );
}

/**
 * The rail's collapse control: a panel glyph — a small outlined rectangle
 * with its left third marked off, the shape of the rail it moves — drawn
 * with Views rather than a character, because no font's glyph for it lines
 * up with the Inter beside it and the app ships no icon set.
 *
 * The app's own rather than the package's `Sidebar.Toggle` for the glyph
 * alone; the state, the toggle and the nav id it points `aria-controls` at
 * are the package's, through `useSidebar()`. The accessible name says what
 * pressing does, as the package's does.
 */
function RailToggle() {
  const { collapsed, toggle, navId } = useSidebar();
  const theme = useTheme();
  const chrome = useChromeColors();
  const webAria = { 'aria-controls': navId } as object;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={collapsed ? 'Expand navigation' : 'Collapse navigation'}
      accessibilityState={{ expanded: !collapsed }}
      aria-expanded={!collapsed}
      {...webAria}
      onPress={toggle}
      style={({ hovered, pressed }) => [
        styles.toggle,
        { borderRadius: theme.radii.md },
        hovered || pressed ? { backgroundColor: chrome.surfaceAlt } : null,
      ]}
    >
      <View aria-hidden style={[styles.toggleGlyph, { borderColor: chrome.muted }]}>
        <View style={[styles.toggleGlyphPane, { borderRightColor: chrome.muted }]} />
      </View>
    </Pressable>
  );
}

/**
 * One row of the rail: a line icon and its label.
 *
 * The app's own rather than the package's `Sidebar.Item`, for one reason:
 * collapsed, the package shows the icon alone, and the reference this rail is
 * measured against keeps a small caption under every icon — which is what
 * lets a 64px strip stay legible without hovering. Everything else the
 * package's item does is done the same way here: `accessibilityRole="link"`
 * with the full label as the accessible name in both states (so a collapsed
 * rail is never a column of unnamed links), `aria-current` on the current
 * page, and the 44dp target-size floor.
 */
function RailItem({
  label,
  icon,
  active,
  collapsed,
  onPress,
}: {
  label: string;
  icon: IconName;
  active: boolean;
  collapsed: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const chrome = useChromeColors();
  // `aria-current` is web-only and outside RN's types; omitted rather than set
  // to undefined when this is not the current page.
  const webAria = (active ? { 'aria-current': 'page' } : {}) as object;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      {...webAria}
      onPress={onPress}
      // Linear's row: selected on `surfaceAlt`, hovered one step quieter on
      // `card`, idle on the canvas itself. Label in ink, glyph in muted, both
      // lifting to the brand ink when the row is the current page.
      style={({ hovered, pressed }) => [
        collapsed ? styles.itemCollapsed : styles.item,
        { borderRadius: theme.radii.md },
        active || pressed
          ? { backgroundColor: chrome.surfaceAlt }
          : hovered
            ? { backgroundColor: chrome.card }
            : null,
      ]}
    >
      <Icon name={icon} size={collapsed ? 18 : 16} color={active ? chrome.brand : chrome.muted} />
      <Text
        // Two lines collapsed: the strip is 64px and "Extraction review" is
        // not, and a caption cut to "Extractio…" names nothing.
        numberOfLines={collapsed ? 2 : 1}
        style={[
          collapsed ? styles.itemCaption : styles.itemLabel,
          {
            color: active ? chrome.brand : chrome.ink,
            fontFamily: theme.typography.body,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dismissLayer: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    // Over the page and under the rail (which the open menu hangs from).
    // react-native-web makes every View a stacking context, so siblings
    // otherwise paint in document order and `main` would cover this.
    zIndex: 5,
  },
  column: {
    flex: 1,
    // Without this a long unbroken cell makes the column refuse to shrink and
    // pushes the rail off screen.
    minWidth: 0,
  },
  footer: {
    // Linear's bottom strip: one 32dp row on the canvas, under the panel.
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    minHeight: 32,
    // 16dp, Linear's: at 8 the last word sat on the window's rounded corner.
    paddingHorizontal: spacing.md,
  },
  footerText: {
    flexShrink: 1,
    fontSize: fontSizes.caption,
    marginLeft: 'auto',
  },
  footerLinkText: {
    fontSize: fontSizes.caption,
    // A link is a target: the label rides in a 24dp line box, WCAG 2.5.8's
    // floor, without the row growing a visible button around it.
    lineHeight: 24,
  },
  headCollapsed: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: 0,
  },
  headToggle: {
    marginLeft: 'auto',
  },
  item: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    marginHorizontal: spacing.sm,
    // 28dp, Linear's nav row — above WCAG 2.5.8's 24dp target floor.
    minHeight: 28,
    paddingHorizontal: spacing.sm,
  },
  itemCaption: {
    fontSize: 11,
    lineHeight: 14,
    maxWidth: 60,
    textAlign: 'center',
  },
  itemCollapsed: {
    alignItems: 'center',
    // Icon over caption with air between rows: the reference this is measured
    // against gives each collapsed entry about a 56px pitch, which is what
    // stops a column of tile-and-word pairs reading as one run of text.
    gap: spacing.xs,
    marginHorizontal: spacing.xs,
    minHeight: 28,
    paddingVertical: spacing.sm,
  },
  itemLabel: {
    flexShrink: 1,
    fontSize: fontSizes.label,
    // Linear's nav label: 13 at medium weight.
    fontWeight: '500',
    lineHeight: 16,
  },
  mainContent: {
    // `flexGrow` so a SHORT page still pushes the footer to the bottom of the
    // viewport rather than leaving it stranded mid-screen with bare canvas
    // under it. On a long page it does nothing and the footer scrolls away.
    flexGrow: 1,
    gap: spacing.md,
    // Centers the column itself; `alignItems` would stretch it instead.
    marginHorizontal: 'auto',
    padding: spacing.xl,
    width: '100%',
  },
  page: {
    flex: 1,
    flexDirection: 'row',
  },
  rail: {
    // No edge of its own: the panel's hairline divides the two.
    borderRightWidth: 0,
    // Above the dismiss layer, so the open menu is pressable and the layer
    // covers only the page.
    zIndex: 10,
  },
  railExpanded: {
    width: 244,
  },
  railFooter: {
    gap: spacing.xs,
    paddingHorizontal: 0,
  },
  scroller: {
    // The page-level scroll container. `flexGrow` rather than a height so its
    // children can share the viewport when the content is short.
    flexGrow: 1,
  },
  scrollerFrame: {
    // THE INSET PANEL — Linear's <main>: 8dp off the window's top and right, the status strip under it
    // (the sidenav is the fourth), a 0.5px hairline and its two-layer
    // shadow. Colour and corner are applied at render, from the theme.
    borderWidth: 0.5,
    flex: 1,
    marginRight: spacing.sm,
    marginTop: spacing.sm,
    overflow: 'hidden',
    // Without this a long unbroken cell — a filename, an email — makes the
    // flex child refuse to shrink and pushes the rail off screen.
    minWidth: 0,
  },
  toggle: {
    alignItems: 'center',
    // 32 like the package's own toggle: the head row is 32 high, and the
    // glyph is the target's centre rather than its extent.
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  toggleGlyph: {
    borderRadius: 3,
    borderWidth: 1.5,
    flexDirection: 'row',
    height: 12,
    width: 16,
  },
  toggleGlyphPane: {
    borderRightWidth: 1.5,
    width: 5,
  },
  workspaceContent: {
    // No padding, no cap, no centering — the child owns all three. `flexGrow`
    // rather than `height: '100%'` so the page still scrolls on a long one.
    flexGrow: 1,
  },
});
