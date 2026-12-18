import { permits } from '@insolvia-ai/api-client';
import type { Case, Debtor, PersonName } from '@insolvia-ai/api-client';
import { Badge } from '@insolvia-ai/design-system';
import { usePathname, useRouter } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { badgeInRow } from '@/components/badge-in-row';
import { useMembership } from '@/api/me';
import { useApi } from '@/api/use-api';
import { AppShell } from '@/components/app-shell';
import { CASE_STATUS_INTENT, CASE_STATUS_LABEL } from '@/components/case-status';
import { recordRecentCase } from '@/components/recent-cases';
import { StatusScreen } from '@/components/status-screen';
import { contentMaxWidth, fontSizes, spacing, useTheme } from '@/theme';

/**
 * The one count the rail shows beside a section's name.
 *
 * `null` is "not read yet, or could not be read", and renders as no badge at
 * all rather than as a zero — a rail that says "Extraction review 0" on every
 * case whose count request failed is worse than one that says nothing.
 *
 * ONLY the review queue, and that is a deliberate limit. The rail is on all
 * seven case screens, so anything counted here is a request every one of them
 * pays. A documents badge cost exactly that and duplicated the documents
 * screen's own listing; the review queue earns it because it is the "somebody
 * owes this case work" signal and no other screen fetches it. The overview
 * reads this rather than asking again.
 */
export interface CaseCounts {
  readonly pendingReview: number | null;
}

/** The case a screen is inside, loaded once by {@link CaseShell}. */
export interface CaseContextValue {
  readonly caseId: string;
  readonly matter: Case;
  /** Empty until intake has been started. */
  readonly debtors: readonly Debtor[];
  readonly counts: CaseCounts;
  /** Whether this firm may see the extraction queue — the rail's own gate. */
  readonly mayReview: boolean;
  /** Re-reads the case and its debtors — for a screen that just changed one. */
  readonly reload: () => Promise<void>;
}

const CaseContext = createContext<CaseContextValue | null>(null);

/**
 * The case the current screen belongs to.
 *
 * Throws outside a {@link CaseShell} rather than returning null: every screen
 * under `/cases/[caseId]` renders inside one by construction, so a null here
 * would be a routing bug wearing an optional chain.
 */
export function useCase(): CaseContextValue {
  const value = useContext(CaseContext);
  if (value === null) {
    throw new Error('useCase() must be called inside <CaseShell>, i.e. under /cases/[caseId]');
  }
  return value;
}

/**
 * One section of a case, in filing order.
 *
 * `segment` is the route segment under `/cases/<id>`; the overview is the empty
 * one. Ordering is the order the work actually happens in, which is the only
 * thing that makes a rail readable as a process rather than an alphabetised
 * menu.
 */
interface Section {
  readonly segment: string;
  readonly label: string;
  /** Present when the section sits behind a firm permission. */
  readonly feature?: 'extraction_review';
  /** Which count, if any, this section shows beside its name. */
  readonly count?: 'pendingReview';
  /** Present when the section exists only for one chapter's cases. */
  readonly chapter?: 13;
}

const SECTIONS: readonly Section[] = [
  { segment: '', label: 'Overview' },
  // "Questionnaire" under the Intake tab: the tab is the group, this page
  // is the debtor's answers, section by section.
  { segment: 'intake', label: 'Questionnaire' },
  { segment: 'petition', label: 'Petition' },
  { segment: 'income', label: 'Income' },
  { segment: 'means-test', label: 'Means test' },
  // Issue 16.2 / #366: a plan is proposed only under Chapter 13.
  { segment: 'plan', label: 'Plan', chapter: 13 },
  { segment: 'documents', label: 'Documents' },
  {
    segment: 'extraction-review',
    label: 'Extraction review',
    feature: 'extraction_review',
    count: 'pendingReview',
  },
  { segment: 'creditor-matrix', label: 'Creditor matrix' },
  { segment: 'forms', label: 'Forms' },
  { segment: 'packet', label: 'Filing packet' },
  { segment: 'team', label: 'Team' },
];

/**
 * The strip's tabs: the sections grouped by the work they serve, so a case
 * shows five tabs rather than eleven. A group with more than one section
 * opens a second row of its own pages. "Intake" keeps its name as a group
 * because the end-to-end flows press it.
 */
const GROUPS: readonly { readonly label: string; readonly segments: readonly string[] }[] = [
  { label: 'Overview', segments: [''] },
  { label: 'Intake', segments: ['intake', 'petition', 'income', 'means-test', 'plan'] },
  { label: 'Documents', segments: ['documents', 'extraction-review'] },
  { label: 'Filing', segments: ['forms', 'creditor-matrix', 'packet'] },
  { label: 'Team', segments: ['team'] },
];

/**
 * A debtor's name as one string, or null when intake has not supplied one.
 *
 * Parts are joined in the order the forms print them and blanks are dropped,
 * so a debtor with only a surname still reads as a name rather than as
 * `undefined undefined Reyes`.
 */
export function personName(name: PersonName | null | undefined): string | null {
  if (name == null) return null;
  const joined = [name.given, name.middle, name.surname, name.suffix]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part !== '')
    .join(' ');
  return joined === '' ? null : joined;
}

/**
 * What to call this case: its debtors if intake has named any, else the
 * chapter and district.
 *
 * Never the id. It is a server-generated uuid that identifies nothing about a
 * person, and a rail that led with one would be the same defect the case list
 * had — see {@link Case.createdBy}, which carries the same warning.
 */
export function caseTitle(matter: Case, debtors: readonly Debtor[]): string {
  const names = debtors
    .map((debtor) => personName(debtor.name))
    .filter((name): name is string => name !== null);
  if (names.length > 0) return names.join(' & ');
  return chapterAndDistrict(matter);
}

/** The case's chapter and district, as one line. Also `caseTitle`'s fallback. */
export function chapterAndDistrict(matter: Case): string {
  return `Chapter ${matter.chapter} · ${matter.district}`;
}

/**
 * The reading column a case screen renders into.
 *
 * The shell gives its child the whole frame beside the rail and caps nothing,
 * because the six screens do not want one measure: five are forms and prose
 * that want a short line, and the overview lays out two columns and wants more.
 * A cap in the shell served whichever of those it was written for and broke the
 * other — at 1440 it gave intake a 1280px-wide "First name" box.
 *
 * So the measure is the screen's own choice, and this is the default: wrap in
 * it, or state a wider one, but state one.
 */
export function CaseColumn({ children }: { children: ReactNode }) {
  return <View style={styles.column}>{children}</View>;
}

/**
 * The frame every screen under `/cases/[caseId]` sits inside: the case's
 * identity, the rail that moves between its sections, and the content column
 * beside them.
 *
 * **This is the tier the app was missing.** The six case screens existed, but
 * nothing above them did — no `_layout.tsx` and no `/cases/[caseId]` — so each
 * one rendered a bare `AppShell` with a heading like "Creditor matrix" and no
 * answer to "of which case?". The only links into any of them came from the
 * case list, six per row, which made the list a menu and made moving from
 * intake to documents a trip back through it. One layout fixes all three: the
 * case is fetched once here, identity comes free to every child, and the six
 * links live in one rail instead of nine rows.
 *
 * **The case is loaded here, not per screen.** {@link useCase} hands children
 * what this already fetched, so a screen that needs the chapter does not spend
 * a request on it. The two calls are made together and a failed debtor read is
 * survivable — see below.
 *
 * **The rail is `Sidebar` from the design system, not a hand-rolled column.**
 * Its items are `Sidebar.Item`, whose native leaf is a `Pressable` with
 * `accessibilityRole="link"` and no `href`. That trade is deliberate here and
 * the opposite of the call `AppShell`'s footer makes: those links LEAVE the app,
 * where a real anchor is the whole point, while these are in-app route changes
 * the router handles either way.
 */
export function CaseShell({ caseId, children }: { caseId: string; children: ReactNode }) {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const membership = useMembership();
  const { call } = useApi();

  const [matter, setMatter] = useState<Case | null>(null);
  const [debtors, setDebtors] = useState<readonly Debtor[]>([]);
  const [counts, setCounts] = useState<CaseCounts>({ pendingReview: null });
  const [error, setError] = useState<string | null>(null);

  // A COURTESY, never a control — the same `permits` rule the case list and the
  // firm screen document. It decides whether the rail shows the section at all
  // AND whether its count is worth asking for; the API re-checks regardless,
  // and the extraction-review screen states the refusal itself rather than
  // 404ing on a page a colleague linked.
  const mayReview =
    membership != null && permits(membership.permissions.extraction_review, 'view_only');

  const load = useCallback(async () => {
    try {
      const result = await call((client) => client.getCase(caseId));
      // !ok means the session ended and useApi already navigated; leaving this
      // in its loading state is correct, because it is about to unmount.
      if (!result.ok) return;
      setMatter(result.value);
      setError(null);
      // The dashboard's "recently viewed" trail (issue 14.7 / #359) — recorded
      // here, once per successful open, rather than in each of the six case
      // screens beneath this shell, since every one of them mounts through it.
      recordRecentCase(caseId);
    } catch {
      // A 404 here means unknown OR not the caller's — the API refuses to say
      // which (see `getCase`), and so does this. "Could not be opened" is the
      // honest wording for both, and re-stating the id would be an oracle.
      setError('This case could not be opened. It may have been removed, or it may not be yours.');
      return;
    }

    // The rail's badge. Read after the case, never before: if the case itself
    // is unreachable this never runs, and the shell shows the refusal rather
    // than a second request failing behind it.
    if (mayReview) {
      try {
        const queue = await call((client) => client.listExtractionCandidates(caseId, 'pending'));
        setCounts({ pendingReview: queue.ok ? queue.value.length : null });
      } catch {
        // A badge is a nicety; the rail is not.
      }
    }

    try {
      const result = await call((client) => client.listDebtors(caseId));
      if (result.ok) setDebtors(result.value);
    } catch {
      // Names are a nicety; the case is not. `caseTitle` already falls back to
      // the chapter and district, so a directory this failed to read costs a
      // nicer heading and nothing else — the same trade the case list makes
      // over its colleague names.
    }
  }, [call, caseId, mayReview]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error !== null) {
    return <StatusScreen title="Case unavailable" message={error} tone="error" />;
  }
  if (matter === null) {
    return <StatusScreen title="Opening case" message="Loading this case…" />;
  }

  const visible = SECTIONS.filter(
    (section) =>
      (section.feature === undefined || mayReview) &&
      (section.chapter === undefined || section.chapter === matter.chapter),
  );

  // Which section is showing, as its route segment — '' for the overview.
  // Derived from the pathname rather than `useSegments()`, whose return type is
  // a tuple narrowed to the CURRENT route, so indexing past its length is a
  // type error rather than the `undefined` the runtime would hand back.
  const base = `/cases/${caseId}`;
  const current = pathname.startsWith(`${base}/`) ? pathname.slice(base.length + 1) : '';
  const title = caseTitle(matter, debtors);
  // `caseTitle` falls back to "Chapter 7 · NDCA" when intake has not named a
  // debtor yet, which is exactly what the subtitle would say — so on a fresh
  // case the header printed it twice. Only worth showing when the title is a
  // person.
  const subtitle = title === chapterAndDistrict(matter) ? null : chapterAndDistrict(matter);

  const groups = GROUPS.map((group) => ({
    label: group.label,
    sections: group.segments
      .map((segment) => visible.find((section) => section.segment === segment))
      .filter((section): section is Section => section !== undefined),
  })).filter((group) => group.sections.length > 0);
  const activeGroup = groups.find((group) =>
    group.sections.some((section) => section.segment === current),
  );
  const go = (segment: string) => {
    router.push(segment === '' ? `/cases/${caseId}` : `/cases/${caseId}/${segment}`);
  };

  return (
    <CaseContext.Provider value={{ caseId, matter, debtors, counts, mayReview, reload: load }}>
      <AppShell frame="workspace">
        {/* THE CASE HEADER: who this is, and its sections as a strip. Chrome
            of the page rather than of the app — the rail holds the app's three
            links and collapses to three icons; a case's seven sections lived
            there for a day and collapsed into a column nobody could read. A
            repository's tabs sit on the repository, not in the site's
            sidebar, and this is the same shape: context line, then the strip,
            then whichever section is open. */}
        {/* LINEAR'S TOPNAV: a 44dp breadcrumb bar on a hairline — "All
            cases › Name" — then the sections as a row of pill tabs. */}
        <View>
          <View style={[styles.context, { borderBottomColor: theme.colors.line }]}>
            {/* A `link` and not a `Sidebar.Item` now that it has left the rail;
                the same role, so the tests and the flows that press "All
                cases" by name still find it. */}
            <Pressable
              accessibilityRole="link"
              aria-label="All cases"
              onPress={() => {
                router.push('/cases');
              }}
              style={({ hovered }) => [
                styles.back,
                { borderRadius: theme.radii.sm },
                hovered ? { backgroundColor: theme.colors.surfaceAlt } : null,
              ]}
            >
              <Text
                style={[
                  styles.backText,
                  { color: theme.colors.ink, fontFamily: theme.typography.body },
                ]}
              >
                All cases
              </Text>
            </Pressable>
            <Text aria-hidden style={[styles.crumbSeparator, { color: theme.colors.muted }]}>
              ›
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.title,
                { color: theme.colors.brand, fontFamily: theme.typography.body },
              ]}
            >
              {title}
            </Text>
            {subtitle === null ? null : (
              <Text
                numberOfLines={1}
                style={[
                  styles.subtitle,
                  { color: theme.colors.muted, fontFamily: theme.typography.body },
                ]}
              >
                {subtitle}
              </Text>
            )}
            {/* The package's Badge pins itself to the top of a row
                (`alignSelf: 'flex-start'`, so it hugs its content); a box of
                its own height is what lets the row centre it. */}
            <View style={styles.status}>
              <Badge style={badgeInRow} intent={CASE_STATUS_INTENT[matter.status]} size="sm">
                {CASE_STATUS_LABEL[matter.status]}
              </Badge>
            </View>
          </View>

          {/* NAMED, and named something other than the rail's: both are
              `role="navigation"`, a landmark, and a screen reader offers
              landmarks by name. Links, not tabs: these change the route. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.sections}
            role="navigation"
            aria-label="Case sections"
          >
            {groups.map((group) => {
              // A waiting review queue shows on its group, so it is seen from
              // every page of the case, not only from Documents.
              const waiting = group.sections.some((section) => section.count !== undefined)
                ? counts.pendingReview
                : null;
              return (
                <StripLink
                  key={group.label}
                  label={
                    waiting === null || waiting === 0 ? group.label : `${group.label} (${waiting})`
                  }
                  active={group === activeGroup}
                  onPress={() => go(group.sections[0]?.segment ?? '')}
                />
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.content}>
          {/* A group's pages: a segmented control at the top of the page,
              not a second row of tabs, so it reads as "pages of the tab
              above" rather than as more tabs. */}
          {activeGroup !== undefined && activeGroup.sections.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.subNav}
              contentContainerStyle={[
                styles.subSections,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radii.md,
                },
              ]}
              role="navigation"
              aria-label={`${activeGroup.label} pages`}
            >
              {activeGroup.sections.map((section) => {
                // The count rides in the LABEL: the link's accessible name is
                // its text, so a separate badge would be silent.
                const badge = section.count === undefined ? null : counts[section.count];
                return (
                  <StripLink
                    key={section.segment}
                    label={
                      badge === null || badge === 0 ? section.label : `${section.label} (${badge})`
                    }
                    active={section.segment === current}
                    quiet
                    onPress={() => go(section.segment)}
                  />
                );
              })}
            </ScrollView>
          ) : null}
          {children}
        </View>
      </AppShell>
    </CaseContext.Provider>
  );
}

/**
 * One link in the case's strip: a 24dp pill, the current one filled. `quiet`
 * is a segment of a group's page control — square-cornered, inside a frame.
 */
function StripLink({
  label,
  active,
  quiet = false,
  onPress,
}: {
  label: string;
  active: boolean;
  quiet?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  // `aria-current` is web-only and outside RN's types; omitted rather than
  // set to undefined when this is not the page.
  const webAria = (active ? { 'aria-current': 'page' } : {}) as object;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      {...webAria}
      onPress={onPress}
      style={({ hovered }) => [
        styles.section,
        quiet ? { borderRadius: theme.radii.sm } : null,
        active
          ? { backgroundColor: theme.colors.surfaceAlt }
          : hovered
            ? { backgroundColor: theme.colors.card }
            : null,
      ]}
    >
      <Text
        style={[
          styles.sectionLabel,
          {
            color: active ? theme.colors.brand : theme.colors.muted,
            fontFamily: theme.typography.body,
            fontWeight: '500',
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: {
    // A 24dp target (WCAG 2.5.8) that reads as a breadcrumb, not a button,
    // until it is hovered.
    justifyContent: 'center',
    minHeight: 24,
    paddingHorizontal: spacing.xs,
  },
  backText: {
    fontSize: fontSizes.label,
    fontWeight: '500',
  },
  context: {
    alignItems: 'center',
    // Linear's top bar: 44dp, a 0.5px hairline under it.
    borderBottomWidth: 0.5,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
  },
  crumbSeparator: {
    fontSize: fontSizes.label,
  },
  section: {
    alignItems: 'center',
    // Linear's view tabs ("Active · Backlog · All issues"): a 24dp pill, the
    // current one filled, the rest bare until hovered.
    borderRadius: 999,
    justifyContent: 'center',
    minHeight: 24,
    paddingHorizontal: 10,
  },
  sectionLabel: {
    fontSize: fontSizes.caption,
    fontWeight: '500',
  },
  sections: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  status: {
    flexDirection: 'row',
  },
  subNav: {
    alignSelf: 'flex-start',
    flexGrow: 0,
    marginBottom: spacing.md,
    maxWidth: '100%',
  },
  subSections: {
    borderWidth: 0.5,
    flexDirection: 'row',
    gap: 2,
    padding: 2,
  },
  subtitle: {
    fontSize: fontSizes.label,
  },
  title: {
    flexShrink: 1,
    fontSize: fontSizes.label,
    fontWeight: '500',
  },
  content: {
    flex: 1,
    // Without this a long unbroken cell — a filename, an email — makes the
    // flex child refuse to shrink and pushes the rail off screen.
    minWidth: 0,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  column: {
    gap: spacing.md,
    // The DEFAULT measure for a case screen, and the reason `CaseColumn`
    // exists rather than a cap up here: these six screens are forms and prose,
    // not tables. Letting the frame decide gave a "First name" input 1280px of
    // it. The one screen that genuinely needs two columns says so itself.
    maxWidth: contentMaxWidth,
    width: '100%',
  },
});
