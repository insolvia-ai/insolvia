import type { CaseSummary, FirmColleague, InsolviaApiClient, Note } from '@insolvia-ai/api-client';
import { Badge, Button } from '@insolvia-ai/design-system';
import { isFiledStatus, permits } from '@insolvia-ai/api-client';
import { Link, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { badgeInRow } from '@/components/badge-in-row';
import { useMembership } from '@/api/me';
import { useApi } from '@/api/use-api';
import { caseTitle, useCase } from '@/components/case-shell';
import { CASE_STATUS_INTENT, CASE_STATUS_LABEL } from '@/components/case-status';
import { Heading } from '@/components/heading';
import { NotesPanel } from '@/components/notes-panel';
import {
  contentMaxWidth,
  fontSizes,
  railBreakpoint,
  spacing,
  useCardSurface,
  useTheme,
} from '@/theme';

import { DocumentRequestsPanel } from './document-requests-panel';
import { EventsPanel } from './events-panel';
import {
  CaseActions,
  DocketFields,
  HistoryActivity,
  LifecycleStatus,
  RecordFiling,
  useLifecycle,
} from './lifecycle';
import { filingStages, stagesComplete } from './stages';
import type { Stage, StageState } from './stages';
import { PortalPanel } from './portal-panel';
import { TasksPanel } from './tasks-panel';

/**
 * A count this screen shows, once it knows it.
 *
 * `null` is "not read yet or could not be read" and renders as an em dash
 * rather than as `0`. The difference matters on this screen more than most: a
 * case with no creditors and a case whose creditors failed to load look
 * identical if both say zero, and only one of them means "go and add some".
 */
type Count = number | null;

/**
 * The counts THIS screen reads.
 *
 * The review queue is deliberately absent: the shell already reads it for the
 * rail's badge and publishes it through `useCase()`, and asking again here
 * would be two requests for one number. Documents are read here rather than
 * there because the rail does not show them — see `CaseCounts`.
 */
interface Counts {
  readonly documents: Count;
  readonly creditors: Count;
  readonly packets: Count;
  readonly people: Count;
}

const NOTHING: Counts = { documents: null, creditors: null, packets: null, people: null };

/** The aside's width — stat tiles and the figures, both of which want a set measure. */
const ASIDE_WIDTH = 300;

/** How many blockers the "needs a human" list shows before deferring. */
const PROBLEMS_SHOWN = 3;

/**
 * A problem's `source` as a human reads it.
 *
 * `source` is a collection name, `case`/`debtors`, or a form series id like
 * `form/b106d`. The form ids are the ones worth translating — `B106D` is what
 * the schedule is actually called, and what a paralegal would search for.
 */
export function sourceLabel(source: string): string {
  if (source.startsWith('form/')) return source.slice('form/'.length).toUpperCase();
  return source.replace(/_/g, ' ');
}

/**
 * `/cases/<id>` — the case's own page.
 *
 * **This route did not exist.** `/cases/<id>` was a 404: there were six case
 * screens and nothing above them, so a case had no destination and the list had
 * to offer six links per row to reach any of it. This is what a row points at
 * now, and it answers the two questions somebody opens a case to ask — where
 * has this got to, and what is waiting on me.
 *
 * **Everything here is read from the API, and only what the API has.** The
 * spine is derived in `stages.ts` from the counts and the completeness gate's
 * own problem list; the money comes from `GET /v1/cases/{id}/summary`, which
 * computes it from the same functions the official schedules print from. There
 * is deliberately no activity feed and no "schedules complete" fraction — the
 * audit log is unreadable to this API by design and nothing serves the other,
 * and inventing either would mean an overview that disagrees with the case.
 */
export function CaseOverview() {
  const theme = useTheme();
  const router = useRouter();
  const { caseId, matter, debtors, counts: shellCounts, mayReview } = useCase();
  const { call } = useApi();
  const { width } = useWindowDimensions();
  // `client_portal` is hidden by default, so most firm users never see the
  // panel — a courtesy; the API re-checks every call it makes.
  const portalLevel = useMembership()?.permissions.client_portal;
  const mayViewPortal = portalLevel !== undefined && permits(portalLevel, 'view_only');
  const mayEditPortal = portalLevel !== undefined && permits(portalLevel, 'add_edit');

  const [counts, setCounts] = useState<Counts>(NOTHING);
  const [colleagues, setColleagues] = useState<readonly FirmColleague[]>([]);
  // `null` while unread or unreadable — the same "we do not know" the counts
  // use, and for the same reason: a case that looks ready because its summary
  // failed to load is worse than one that says nothing.
  const [summary, setSummary] = useState<CaseSummary | null>(null);
  const [notes, setNotes] = useState<readonly Note[]>([]);

  // A SEPARATE effect and callback from the one below, rather than folded into
  // `loadAll`: `NotesPanel` re-reads through this after every add, edit and
  // delete, which the counts/summary/colleagues trio has no reason to redo.
  const loadNotes = useCallback(async () => {
    try {
      const result = await call((client) => client.listNotes(caseId));
      if (result.ok) setNotes(result.value);
    } catch {
      // A nicety next to the spine, the same trade every read below makes: the
      // panel simply keeps showing whatever it last had.
    }
  }, [call, caseId]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  useEffect(() => {
    // Guards the state writes against a case the user navigated away from
    // mid-flight, which is easy to do from the rail.
    let live = true;

    /**
     * One count, read on its own and allowed to fail on its own.
     *
     * A page showing four counts and one em dash is useful; one that shows an
     * error because the packet list was briefly unhappy is not. Every read here
     * is a nicety next to the case itself, which the shell above has already
     * loaded — or this screen would not be rendering.
     */
    const read = async <T,>(
      request: (client: InsolviaApiClient) => Promise<readonly T[]>,
    ): Promise<Count> => {
      try {
        const result = await call(request);
        return result.ok ? result.value.length : null;
      } catch {
        return null;
      }
    };

    const loadAll = async () => {
      const [documents, creditors, packets, people] = await Promise.all([
        read((client) => client.listDocuments(caseId)),
        read((client) => client.listCaseEntities(caseId, 'creditors')),
        read((client) => client.listCasePackets(caseId)),
        read((client) => client.listCaseAssignees(caseId)),
      ]);
      if (!live) return;
      setCounts({ documents, creditors, packets, people });

      try {
        const answered = await call((client) => client.getCaseSummary(caseId));
        if (live && answered.ok) setSummary(answered.value);
      } catch {
        // Same trade as the counts. The spine still renders from what the
        // counts know, and simply claims nothing about readiness.
      }

      try {
        const directory = await call((client) => client.listFirmDirectory());
        if (live && directory.ok) setColleagues(directory.value);
      } catch {
        // A subject is a worse answer than a name and a much better one than an
        // error over a page that otherwise loaded — the same trade the case
        // list makes.
      }
    };

    void loadAll();
    return () => {
      live = false;
    };
  }, [call, caseId]);

  const openedBy =
    colleagues.find((colleague) => colleague.subject === matter.createdBy)?.displayName ??
    matter.createdBy;

  const stages = filingStages({
    matter,
    debtors,
    documents: counts.documents,
    creditors: counts.creditors,
    packets: counts.packets,
    pendingReview: shellCounts.pendingReview,
    problems: summary?.problems ?? null,
    readyToFile: summary?.readyToFile ?? null,
    mayReview,
  });

  const stacked = width < railBreakpoint;
  const waiting = shellCounts.pendingReview !== null && shellCounts.pendingReview > 0;
  const life = useLifecycle(colleagues);
  const filed = isFiledStatus(matter.status);
  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  // Done stages fold into the count: what the page shows is what is LEFT.
  // An idle review queue is "nothing waiting", not work left; every other
  // idle stage ("No creditors yet") is.
  const counted = stages.filter((stage) => !(stage.key === 'review' && stage.state === 'idle'));
  const open = counted.filter((stage) => stage.state !== 'done');

  return (
    <>
      {/* ── Header: the case once, and the one next move ───────────────── */}
      <View style={styles.head}>
        <View style={styles.headRow}>
          <Heading level={1}>{caseTitle(matter, debtors)}</Heading>
          <CaseActions life={life} />
        </View>
        <LifecycleStatus life={life} />
      </View>

      <View style={[styles.columns, stacked ? styles.columnsStacked : null]}>
        <View style={styles.main}>
          {filed ? (
            <>
              {/* After filing, the court's calendar is the work. */}
              <EventsPanel colleagues={colleagues} />
              <TasksPanel caseId={caseId} />
              <DocumentRequestsPanel caseId={caseId} />
            </>
          ) : (
            <>
              {/* ── Before filing: what is left, in one place ─────────────── */}
              <Section
                title="Filing readiness"
                meta={
                  summary === null
                    ? 'checking…'
                    : `${stagesComplete(counted)} of ${counted.length} ready`
                }
              >
                {open.length === 0 ? (
                  <Text style={[styles.note, muted]}>Every stage is complete.</Text>
                ) : (
                  <View>
                    {open.map((stage, index) => (
                      <StageRow
                        key={stage.key}
                        stage={stage}
                        last={index === open.length - 1}
                        caseId={caseId}
                      />
                    ))}
                  </View>
                )}

                {summary !== null && !summary.readyToFile && summary.problems.length > 0 ? (
                  <View style={styles.blockers}>
                    <Heading level={3} size="body">
                      Needs a human
                    </Heading>
                    {summary.problems.slice(0, PROBLEMS_SHOWN).map((problem, index) => (
                      <Blocker
                        key={`${problem.source}-${problem.field ?? index}`}
                        label={sourceLabel(problem.source)}
                        message={problem.message}
                      />
                    ))}
                    {summary.problems.length > PROBLEMS_SHOWN ? (
                      <Text style={[styles.note, muted]}>
                        …and {summary.problems.length - PROBLEMS_SHOWN} more, listed in full on the
                        filing packet screen.
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.actions}>
                  {waiting ? (
                    <Button
                      size="sm"
                      onPress={() => {
                        router.push(`/cases/${caseId}/extraction-review`);
                      }}
                    >
                      Review {String(shellCounts.pendingReview)} records
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    intent="secondary"
                    onPress={() => {
                      router.push(`/cases/${caseId}/packet`);
                    }}
                  >
                    Filing packet
                  </Button>
                </View>
              </Section>

              {matter.status === 'ready_to_file' && life.mayEdit ? (
                <Section title="Record the filing" meta="once the court has the petition">
                  <RecordFiling life={life} />
                </Section>
              ) : null}

              <TasksPanel caseId={caseId} />
              <DocumentRequestsPanel caseId={caseId} />
              <EventsPanel colleagues={colleagues} anchors={false} />
            </>
          )}

          {/* ── Activity: the case's moves and its notes, together ─────── */}
          <Section
            title="Activity"
            meta={`${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`}
          >
            <View style={styles.activity}>
              <HistoryActivity life={life} />
              <NotesPanel caseId={caseId} notes={notes} onChanged={() => void loadNotes()} />
            </View>
          </Section>
        </View>

        {/* ── Details: the case's facts, one row each ──────────────────── */}
        <View style={stacked ? styles.asideStacked : styles.aside}>
          <Section title="Details">
            <Property label="Status">
              <View style={styles.badges}>
                <Badge style={badgeInRow} intent={CASE_STATUS_INTENT[matter.status]} size="sm">
                  {CASE_STATUS_LABEL[matter.status]}
                </Badge>
                {matter.archivedAt !== undefined ? (
                  <Badge style={badgeInRow} intent="neutral" size="sm">
                    Archived
                  </Badge>
                ) : null}
              </View>
            </Property>
            <Property label="Chapter" value={String(matter.chapter)} />
            <Property label="District" value={matter.district} />
            <Property label="Opened" value={`${matter.createdAt.slice(0, 10)} · ${openedBy}`} />
            <Property
              label="On the case"
              value={counts.people === null ? '—' : String(counts.people)}
            />
            {filed && matter.filedAt != null ? (
              <Property label="Filed" value={matter.filedAt} />
            ) : null}
            <View style={styles.docket}>
              <DocketFields life={life} />
            </View>
          </Section>

          <Section title="Totals">
            <Property
              label="Creditors"
              value={counts.creditors === null ? '—' : String(counts.creditors)}
            />
            <Property
              label="Documents"
              value={counts.documents === null ? '—' : String(counts.documents)}
            />
            <Property label="Assets" value={summary?.totals.assets} mono />
            <Property label="Total liabilities" value={summary?.totals.liabilities} mono />
          </Section>

          {mayViewPortal ? (
            <Section title="Client portal">
              <PortalPanel caseId={caseId} debtors={debtors} mayEdit={mayEditPortal} />
            </Section>
          ) : null}
        </View>
      </View>
    </>
  );
}

/** One fact in the details sidebar: a muted label, its value at the right. */
function Property({
  label,
  value,
  mono = false,
  children,
}: {
  label: string;
  value?: string | undefined;
  mono?: boolean;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.property}>
      <Text
        style={[
          styles.propertyLabel,
          { color: theme.colors.muted, fontFamily: theme.typography.body },
        ]}
      >
        {label}
      </Text>
      {children ?? (
        <Text
          numberOfLines={1}
          style={[
            styles.propertyValue,
            {
              color: theme.colors.ink,
              fontFamily: mono ? theme.typography.mono : theme.typography.body,
            },
          ]}
        >
          {value ?? '—'}
        </Text>
      )}
    </View>
  );
}

/**
 * A titled block — the page's one grouping unit, and now a CARD.
 *
 * A hairline under a heading was enough while the palette had a saturated
 * ground doing the separating. It is not enough on warm neutrals: with no
 * colour between a block and the page, a rule on its own reads as a wireframe
 * rather than as an object. A white surface, a hairline border and the brand's
 * `lg` corner is what makes it a thing rather than a gap.
 *
 * THE HEAD IS A BAND, NOT A LINE. The title used to sit four pixels above its
 * rule with the first row eight below it, which put the heading closer to the
 * content than the content's rows were to each other — so the eye read it as
 * the first row rather than as the label of the block. It now takes a gutter
 * on each side of the rule (`spacing.md`, the same step as the card's own
 * rhythm), which is what every card pattern this app sits beside does: the
 * head is its own region, and the space is what says so.
 */
function Section({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
  const theme = useTheme();
  const card = useCardSurface();
  return (
    <View style={[styles.section, card]}>
      <View style={[styles.sectionHead, { borderBottomColor: theme.colors.line }]}>
        <Heading level={2} size="body" style={styles.sectionTitle}>
          {title}
        </Heading>
        {meta === undefined ? null : (
          <Text
            style={[
              styles.sectionMeta,
              { color: theme.colors.muted, fontFamily: theme.typography.body },
            ]}
          >
            {meta}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

/**
 * One stage of the spine.
 *
 * The state is carried THREE ways — the marker's fill, the word in the right
 * column, and the sentence underneath — because colour alone is not a status.
 * A reader who cannot use the hue still gets "blocked" and the reason.
 */
function StageRow({ stage, last, caseId }: { stage: Stage; last: boolean; caseId: string }) {
  const theme = useTheme();
  const tone = stageTone(stage.state, theme.colors);
  const labelColor = { color: stage.state === 'idle' ? theme.colors.muted : theme.colors.ink };

  return (
    <View style={styles.stage}>
      <View style={styles.stageRail}>
        <View
          style={[
            styles.stageMark,
            { borderColor: tone, backgroundColor: stage.state === 'done' ? tone : 'transparent' },
          ]}
        />
        {last ? null : <View style={[styles.stageLine, { backgroundColor: theme.colors.line }]} />}
      </View>

      <View style={styles.stageBody}>
        {/* Only the filing-packet row links out today (issue 13.2 / #343),
            to the forms hub its `segment` now names — the other stages'
            `segment` is read by nothing yet, which is a separate, larger
            change (every row becoming a real `<a href>`, cases/index.tsx's
            own reason for using `Link` over a pressable) this issue does not
            ask for. */}
        {stage.key === 'packet' && stage.segment !== undefined ? (
          <Link
            href={`/cases/${caseId}/${stage.segment}`}
            aria-label={`${stage.label} — go to the forms hub`}
            style={[
              styles.stageLabel,
              styles.stageLabelLink,
              labelColor,
              { fontFamily: theme.typography.body },
            ]}
          >
            {stage.label}
          </Link>
        ) : (
          <Text style={[styles.stageLabel, labelColor, { fontFamily: theme.typography.body }]}>
            {stage.label}
          </Text>
        )}
        <Text
          style={[
            styles.stageNote,
            { color: theme.colors.muted, fontFamily: theme.typography.body },
          ]}
        >
          {stage.note}
        </Text>
      </View>

      {/* The UI face, not mono: this column holds a state word ("blocked",
          "complete") far more often than a figure, and brand/fonts.json keeps
          mono for what has to align or be read back. The one date it carries
          gets `tabular-nums` and nothing else. */}
      <Text style={[styles.stageMeta, { color: tone, fontFamily: theme.typography.body }]}>
        {stage.meta}
      </Text>
    </View>
  );
}

function stageTone(state: StageState, colors: ReturnType<typeof useTheme>['colors']): string {
  if (state === 'done') return colors.success;
  if (state === 'active') return colors.primary;
  if (state === 'blocked') return colors.danger;
  return colors.muted;
}

/** One reason the gate refused, with the stripe that says it is a refusal. */
function Blocker({ label, message }: { label: string; message: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.blocker, { borderLeftColor: theme.colors.danger }]}>
      <View style={styles.blockerTop}>
        <Badge style={badgeInRow} intent="danger" size="sm">
          {label}
        </Badge>
      </View>
      <Text
        style={[
          styles.blockerText,
          { color: theme.colors.muted, fontFamily: theme.typography.body },
        ]}
      >
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  activity: { gap: spacing.md },
  aside: {
    gap: spacing.md,
    width: ASIDE_WIDTH,
  },
  asideStacked: {
    gap: spacing.md,
    width: '100%',
  },
  badges: { flexDirection: 'row', gap: spacing.xs },
  blocker: {
    // Inside a card already, so only the severity stripe marks it.
    borderLeftWidth: 2,
    gap: spacing.xs,
    paddingLeft: spacing.md,
  },
  blockerText: {
    fontSize: fontSizes.label,
    lineHeight: 20,
  },
  blockerTop: {
    flexDirection: 'row',
  },
  blockers: { gap: spacing.sm, marginTop: spacing.md },
  columns: {
    flexDirection: 'row',
    // Linear's tile gutter: 16dp between cards, both ways.
    gap: spacing.md,
    maxWidth: contentMaxWidth + spacing.md + ASIDE_WIDTH,
  },
  columnsStacked: {
    flexDirection: 'column',
  },
  docket: { marginTop: spacing.md },
  head: {
    gap: spacing.xs,
    marginBottom: spacing.lg,
    // Above the columns: react-native-web gives every view its own stacking
    // layer, so the "⋯" menu would otherwise open under the Details card.
    zIndex: 1,
  },
  headRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  main: {
    flex: 1,
    gap: spacing.md,
    // Capped at the reading measure: every row puts a label at one edge and
    // its state at the other, and on a wide display the two drift apart.
    maxWidth: contentMaxWidth,
    minWidth: 0,
  },
  note: {
    fontSize: fontSizes.label,
    lineHeight: 20,
  },
  property: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    minHeight: 32,
  },
  propertyLabel: { fontSize: fontSizes.label, fontWeight: '500' },
  propertyValue: {
    flexShrink: 1,
    fontSize: fontSizes.label,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  section: {
    borderWidth: 0.5,
    padding: spacing.md,
  },
  sectionHead: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionMeta: {
    fontSize: fontSizes.label,
    lineHeight: 20,
  },
  sectionTitle: {
    flexShrink: 0,
  },
  stage: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  stageBody: {
    flex: 1,
    gap: 1,
    minWidth: 0,
    paddingBottom: spacing.md,
  },
  stageLabel: {
    fontSize: fontSizes.label,
    fontWeight: '600',
    lineHeight: 20,
  },
  stageLabelLink: {
    textDecorationLine: 'underline',
  },
  stageLine: {
    bottom: 0,
    left: 5,
    position: 'absolute',
    top: 14,
    width: 1,
  },
  stageMark: {
    borderWidth: 1.5,
    height: 11,
    marginTop: 3,
    width: 11,
  },
  stageMeta: {
    fontSize: fontSizes.caption,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    lineHeight: 20,
  },
  stageNote: {
    fontSize: fontSizes.caption,
    lineHeight: fontSizes.caption * 1.5,
  },
  stageRail: {
    alignItems: 'center',
    alignSelf: 'stretch',
    width: 11,
  },
});
