import { Button } from '@insolvia-ai/design-system';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Wordmark } from '@/components/wordmark';
import { appEnvironment, buildStamp, environmentInfo } from '@/config/environment';
import { usePortalSession } from '@/session';
import { contentMaxWidth, fontSizes, spacing, useChromeColors, useTheme } from '@/theme';

export interface PortalShellProps {
  children: ReactNode;
}

/**
 * The client portal's page frame (ADR 0023) — a band across the top, the page
 * under it, a footer at the end. Deliberately NOT `AppShell`.
 *
 * `AppShell` is the FIRM's frame: its rail links Home, Cases and Firm, its
 * account menu reads the staff session and the staff `/v1/me`, and every one
 * of those is a door a debtor has no business seeing — let alone pressing
 * into a screen whose every call answers 401 to their token. So the portal
 * gets a frame of its own that knows only the portal session: the wordmark,
 * who is signed in, and the way out. Nothing in this file imports the staff
 * session, `MeProvider` or the rail.
 *
 * A TOP BAND, NOT A RAIL, because there is nothing to navigate between yet:
 * one landing screen in this PR, a questionnaire and a document checklist in
 * the next three. A rail for one destination is chrome describing nothing.
 * The band is chrome in the app's sense — the scheme's `canvas`, with the
 * content in the same inset panel `AppShell` uses — so a firm user and their
 * client see the same product, and it
 * stays OUTSIDE the scroller as `AppShell`'s rail does — the way out never
 * scrolls away.
 *
 * Landmarks: `banner` (the band — it holds the wordmark AND the sign-out, so
 * unlike the staff frame it is not a landmark around one word), `main`, and
 * `contentinfo` as `main`'s sibling inside the scroller.
 */
export function PortalShell({ children }: PortalShellProps) {
  const theme = useTheme();
  const chrome = useChromeColors();
  const { status, user, signOut } = usePortalSession();
  const env = environmentInfo(appEnvironment);

  return (
    <View style={[styles.page, { backgroundColor: chrome.bg }]}>
      <View role="banner" style={styles.band}>
        <View style={styles.identity}>
          <Wordmark onChrome />
          <Text
            style={[styles.caption, { color: chrome.muted, fontFamily: theme.typography.body }]}
          >
            Client portal
          </Text>
        </View>
        {status === 'signed-in' ? (
          <View style={styles.account}>
            {user?.email == null ? null : (
              <Text
                numberOfLines={1}
                style={[styles.email, { color: chrome.muted, fontFamily: theme.typography.body }]}
              >
                {user.email}
              </Text>
            )}
            <Button size="sm" intent="secondary" onPress={signOut}>
              Sign out
            </Button>
          </View>
        ) : null}
      </View>

      <ScrollView
        style={[
          styles.scrollerFrame,
          {
            backgroundColor: theme.colors.bg,
            borderColor: theme.colors.line,
            borderRadius: theme.radii.lg,
            boxShadow: `0px 0.5px 1px 1px rgba(0, 0, 0, ${theme.scheme === 'dark' ? 0.3 : 0.04})`,
          },
        ]}
        contentContainerStyle={styles.scroller}
      >
        <View role="main" style={[styles.main, { maxWidth: contentMaxWidth }]}>
          {children}
        </View>
      </ScrollView>
      {/* The status strip on the canvas under the panel, as in AppShell —
          never inside the scrolling page. */}
      <View role="contentinfo" style={styles.footer}>
        <Text
          numberOfLines={1}
          style={[styles.footerText, { color: chrome.muted, fontFamily: theme.typography.body }]}
        >
          © 2026 Insolvia · {env.label} · {env.host} · {buildStamp}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  account: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: spacing.md,
    minWidth: 0,
  },
  band: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    // The signed-in row holds a 48dp button; holding the same height signed
    // out keeps the page from jumping 22px down when sign-in completes.
    // Linear's top bar height.
    minHeight: 44,
    gap: spacing.md,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  caption: {
    fontSize: fontSizes.label,
  },
  email: {
    flexShrink: 1,
    fontSize: fontSizes.label,
  },
  footer: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    minHeight: 32,
    paddingHorizontal: spacing.md,
  },
  footerText: {
    fontSize: fontSizes.caption,
  },
  identity: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: spacing.md,
  },
  main: {
    // Pushes the footer to the viewport's foot on a short page — AppShell's
    // reason for the same rule.
    flexGrow: 1,
    gap: spacing.md,
    marginHorizontal: 'auto',
    padding: spacing.xl,
    width: '100%',
  },
  page: {
    flex: 1,
  },
  scroller: {
    flexGrow: 1,
  },
  scrollerFrame: {
    // The inset panel, as in AppShell: 8dp off the window below the band.
    borderWidth: 0.5,
    flex: 1,
    marginHorizontal: spacing.sm,
    minWidth: 0,
    overflow: 'hidden',
  },
});
