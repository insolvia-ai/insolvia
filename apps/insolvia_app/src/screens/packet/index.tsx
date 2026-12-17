import { isFiledStatus } from '@insolvia-ai/api-client';
import type { Job, Packet } from '@insolvia-ai/api-client';
import { Badge, Button } from '@insolvia-ai/design-system';
import type { BadgeIntent } from '@insolvia-ai/design-system';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { badgeInRow } from '@/components/badge-in-row';
import { useApi } from '@/api/use-api';
import { CaseColumn } from '@/components/case-shell';
import { Heading } from '@/components/heading';
import { LiveStatus } from '@/components/live-status';
import {
  DEFAULT_OUTPUT_OPTIONS,
  OutputOptionsPanel,
  outputOptionsRequestFrom,
  type FormsSubsetOption,
  type OutputOptionsValue,
} from '@/components/output-options-panel';
import { openDownload } from '@/screens/documents/browser';
import { fontSizes, spacing, useTheme } from '@/theme';

import { FilingApprovalPanel } from './filing-approval-panel';
import { FilingSetPanel } from './filing-set-panel';

/**
 * How often a running assembly is polled. Assembly takes seconds to a couple
 * of minutes; two seconds keeps the wait honest without hammering the API.
 */
const POLL_INTERVAL_MS = 2000;

/**
 * One reason the gate refused, as the worker's `blocked` result lists them —
 * `problem_json` in services/api core/packet_assembly.py: `source` and
 * `message` always, `itemId`/`field` only when one record owns the fix.
 */
interface PacketProblem {
  readonly source: string;
  readonly message: string;
  readonly itemId?: string;
  readonly field?: string;
}

/**
 * Where the trigger currently stands. `blocked` is a SETTLED, successful
 * outcome — the job ran and its answer is the fix list — which is why it is a
 * state of its own rather than an error message.
 */
type Assembly =
  | { readonly phase: 'idle' }
  | { readonly phase: 'running'; readonly jobId: string }
  | { readonly phase: 'blocked'; readonly problems: readonly PacketProblem[] }
  | { readonly phase: 'failed'; readonly message: string };

type ListState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly packets: readonly Packet[] }
  | { readonly kind: 'error'; readonly message: string };

/**
 * One advisory finding, as the review worker's `reviewed` report lists them —
 * `finding_json` in services/api core/petition_review.py: every key always
 * present.
 */
interface ReviewFinding {
  readonly severity: 'high' | 'medium' | 'low';
  readonly form: string;
  readonly line: string;
  readonly message: string;
}

interface ReviewReport {
  readonly findings: readonly ReviewFinding[];
}

/**
 * Where the AI review stands. Mirrors {@link Assembly}: `blocked` and
 * `reviewed` are both SETTLED, successful outcomes — a review that answers
 * "assemble first" did its job, and so did one that answers with an empty
 * findings list.
 */
type Review =
  | { readonly phase: 'idle' }
  | { readonly phase: 'running'; readonly jobId: string }
  | { readonly phase: 'blocked'; readonly problems: readonly PacketProblem[] }
  | { readonly phase: 'reviewed'; readonly report: ReviewReport }
  | { readonly phase: 'failed'; readonly message: string };

const SEVERITY_INTENT: Record<ReviewFinding['severity'], BadgeIntent> = {
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
};

const SEVERITY_LABEL: Record<ReviewFinding['severity'], string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

/** The shared problems decoding, reused by {@link decodeReviewOutcome}. */
function decodeProblems(raw: unknown): readonly PacketProblem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const problems: PacketProblem[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const problem = entry as Record<string, unknown>;
    if (typeof problem.source === 'string' && typeof problem.message === 'string') {
      problems.push({
        source: problem.source,
        message: problem.message,
        ...(typeof problem.itemId === 'string' ? { itemId: problem.itemId } : {}),
        ...(typeof problem.field === 'string' ? { field: problem.field } : {}),
      });
    }
  }
  return problems;
}

/**
 * The review worker's result, narrowed field by field for the same reason
 * {@link decodeOutcome} is: `Job.result` is per-kind, and a malformed report
 * should degrade to an empty findings list, never to a crash.
 */
function decodeReviewOutcome(
  result: Readonly<Record<string, unknown>> | null | undefined,
):
  | { readonly outcome: 'blocked'; readonly problems: readonly PacketProblem[] }
  | { readonly outcome: 'reviewed'; readonly report: ReviewReport } {
  if (result != null && result.outcome === 'blocked') {
    return { outcome: 'blocked', problems: decodeProblems(result.problems) };
  }
  const report =
    result != null && typeof result.report === 'object' && result.report !== null
      ? (result.report as Record<string, unknown>)
      : {};
  const findings: ReviewFinding[] = [];
  if (Array.isArray(report.findings)) {
    for (const raw of report.findings) {
      if (typeof raw !== 'object' || raw === null) {
        continue;
      }
      const entry = raw as Record<string, unknown>;
      if (
        (entry.severity === 'high' || entry.severity === 'medium' || entry.severity === 'low') &&
        typeof entry.form === 'string' &&
        typeof entry.line === 'string' &&
        typeof entry.message === 'string'
      ) {
        findings.push({
          severity: entry.severity,
          form: entry.form,
          line: entry.line,
          message: entry.message,
        });
      }
    }
  }
  return { outcome: 'reviewed', report: { findings } };
}

/**
 * The worker's result, narrowed field by field rather than cast: `Job.result`
 * is `Record<string, unknown>` on purpose (its shape is per-kind), and a
 * malformed one should degrade to "assembled, reload the list" — the list is
 * the durable truth — never to a crash.
 */
function decodeOutcome(
  result: Readonly<Record<string, unknown>> | null | undefined,
):
  | { readonly outcome: 'assembled' }
  | { readonly outcome: 'blocked'; readonly problems: readonly PacketProblem[] } {
  if (result != null && result.outcome === 'blocked') {
    return { outcome: 'blocked', problems: decodeProblems(result.problems) };
  }
  return { outcome: 'assembled' };
}

/**
 * The gate's `source` in a person's words. Collection names come from the
 * generic entity framework; `form/<x>` names a projection refusal on that
 * official form.
 */
function describeSource(source: string): string {
  if (source.startsWith('form/')) {
    return `Form ${source.slice('form/'.length).toUpperCase()}`;
  }
  const labels: Record<string, string> = {
    case: 'Case',
    debtors: 'Debtors',
    packet: 'Packet',
    packets: 'Packet',
    petitions: 'Petition',
    sofa_entries: 'Financial affairs',
    creditors: 'Creditors',
    claims: 'Claims',
    exemptions: 'Exemptions',
    income_summaries: 'Income',
    employments: 'Employment',
    households: 'Households',
    expenses: 'Expenses',
    dependents: 'Dependents',
    codebtors: 'Codebtors',
    contract_leases: 'Contracts and leases',
    plans: 'Chapter 13 plan',
  };
  return labels[source] ?? source.replace(/_/g, ' ');
}

/**
 * A short label for a non-default packet's options (issue 13.11) — "so a
 * draft is distinguishable from a filing set after the fact" applied to the
 * list row, not just the stored record. `null` for the plain filing set,
 * which the row's absence of a badge already says.
 */
function describePacketOptions(options: Packet['options']): string | null {
  const labels: string[] = [];
  if (options.draftWatermark) labels.push('Draft');
  if (options.signaturePages === 'only') labels.push('Signature pages only');
  if (options.signaturePages === 'omit') labels.push('Signature pages omitted');
  if (options.signElectronically) labels.push('/s/ signed');
  if (options.forms !== undefined) labels.push('Partial set');
  if (options.amendedOnly) labels.push('Amendment');
  return labels.length > 0 ? labels.join(' · ') : null;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * `/cases/<id>/packet` — assemble and download the case's filing packet
 * (issue #96): the Chapter 7 set, or the Chapter 13 set with its plan
 * (issue #367).
 *
 * The shape follows the pipeline it fronts (ADR 0018): "Assemble" accepts a
 * `packet_assembly` job and this screen POLLS the job's status — the client
 * never sees the queue, only the API's record of it. A settled job lands in
 * one of three places, and only one of them is an error:
 *
 * - **assembled** — the packet is stored server-side; the list below is
 *   reloaded and the download button mints a short-lived URL on press (the
 *   same never-on-render rule the documents screen states).
 * - **blocked** — the completeness gate refused, and the problem list IS the
 *   deliverable: every reason, per record, so the preparer fixes the case in
 *   one pass. Rendered as a list, not collapsed into a toast.
 * - **failed** — the pipeline itself broke; the preparer-safe message from
 *   the job record is shown verbatim and the button re-enables.
 *
 * Old packets stay listed after re-assembly — the server keeps every one, so
 * the packet an attorney reviewed last week is still openable.
 *
 * The AI review (issue #97) rides the same pipeline as its own
 * `petition_review` job: "Run AI review" accepts, the same-shaped poll loop
 * watches, and a settled job renders advisory findings (severity, form,
 * line, message) or the blocked list saying why nothing was reviewable.
 * Findings never change anything — the copy says so, because "advisory
 * only" is the feature's defining rule.
 */
export function FilingPacket({ caseId }: { readonly caseId: string }) {
  const theme = useTheme();
  const { call } = useApi();

  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [assembly, setAssembly] = useState<Assembly>({ phase: 'idle' });
  const [review, setReview] = useState<Review>({ phase: 'idle' });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activity, setActivity] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  // Output options (issue 13.11): a draft watermark, the printed date,
  // signature-page selection, `/s/` electronic signatures, and — via
  // `formOptions`/`selectedForms` — a chosen subset of the case's own filed
  // forms. `formOptions` is loaded alongside the packet list so the subset
  // checklist can name real forms rather than a hard-coded guess.
  const [options, setOptions] = useState<OutputOptionsValue>(DEFAULT_OUTPUT_OPTIONS);
  const [formOptions, setFormOptions] = useState<readonly FormsSubsetOption[]>([]);
  const [selectedForms, setSelectedForms] = useState<readonly string[] | undefined>(undefined);
  // Whether the case is filed (issue #370) — the one state in which an
  // amendment can be assembled, and so the one state the panel offers it.
  // Best-effort like the forms checklist: a failed read just leaves the
  // toggle hidden, and the plain assemble path is unaffected.
  const [caseFiled, setCaseFiled] = useState(false);
  // The case's chapter (issue #367): a Chapter 13 case assembles its own set,
  // with the plan. Chapter 7 until the case reads, which is what the screen
  // said before a Chapter 13 packet could be assembled at all.
  const [chapter, setChapter] = useState(7);
  // Bumped on every successful assembly so the filing set re-reads the new
  // packet's file checks (ADR 0024 PR 3).
  const [filingSetKey, setFilingSetKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const result = await call((client) => client.listCasePackets(caseId));
      if (result.ok) {
        setList({ kind: 'ready', packets: result.value });
      }
    } catch {
      setList({ kind: 'error', message: 'Could not load this case’s packets.' });
    }
  }, [call, caseId]);

  // The forms-subset checklist's own load, kept independent of the packet
  // list's: a case whose forms hub is momentarily unreachable must not take
  // the packet list down with it — it just means "print a subset" offers no
  // subset this load, and the plain "Assemble packet" button still works.
  const loadFormOptions = useCallback(async () => {
    try {
      const result = await call((client) => client.listCaseForms(caseId));
      if (result.ok) {
        setFormOptions(
          result.value.map((form) => ({
            value: form.form,
            label: form.officialNumber !== '' ? form.officialNumber : form.title,
          })),
        );
      }
    } catch {
      // No subset checklist this load; the plain assemble path is unaffected.
    }
  }, [call, caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadFormOptions();
  }, [loadFormOptions]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await call((client) => client.getCase(caseId));
        if (!cancelled && result.ok) {
          setCaseFiled(isFiledStatus(result.value.status));
          setChapter(result.value.chapter);
        }
      } catch {
        // No amendment toggle this load.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [call, caseId]);

  const settle = useCallback(
    (job: Job) => {
      if (job.status === 'succeeded') {
        const outcome = decodeOutcome(job.result);
        if (outcome.outcome === 'blocked') {
          setAssembly({ phase: 'blocked', problems: outcome.problems });
          setActivity('');
          return;
        }
        setAssembly({ phase: 'idle' });
        setActivity('Packet assembled. It is ready to download below.');
        setFilingSetKey((key) => key + 1);
        void load();
        return;
      }
      // failed: the record's failure block carries the preparer-safe words.
      setAssembly({
        phase: 'failed',
        message: job.failure?.message ?? 'Assembly did not finish. Try again in a moment.',
      });
      setActivity('');
    },
    [load],
  );

  /**
   * The poll loop, alive exactly while a job is running. First check fires
   * immediately — a small case assembles in seconds and should read that way
   * — then every {@link POLL_INTERVAL_MS}. Cancelled on unmount and whenever
   * the phase leaves `running`, so a settled job cannot set state twice.
   */
  useEffect(() => {
    if (assembly.phase !== 'running') {
      return;
    }
    const jobId = assembly.jobId;
    let cancelled = false;
    const check = async () => {
      try {
        const result = await call((client) => client.getCaseJob(caseId, jobId));
        if (cancelled || !result.ok) {
          return;
        }
        const job = result.value;
        if (job.status === 'succeeded' || job.status === 'failed') {
          settle(job);
        }
      } catch {
        // A dropped poll is not a failed job; the next tick asks again.
      }
    };
    void check();
    const timer = setInterval(() => {
      void check();
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [assembly, call, caseId, settle]);

  const assemble = async () => {
    if (assembly.phase === 'running') {
      return;
    }
    setActionError(null);
    setActivity('Assembling the filing packet…');
    try {
      // An amendment picks its own forms (the API refuses a subset with
      // it), and is only ever sent for a filed case.
      const amending = caseFiled && options.amendedOnly;
      const outputOptions = {
        ...outputOptionsRequestFrom({ ...options, amendedOnly: amending }),
        ...(selectedForms === undefined || amending ? {} : { forms: selectedForms }),
      };
      // Omitted entirely — not sent as `{}` — when nothing was asked for, so
      // the plain "Assemble packet" press still sends exactly `{kind}`, the
      // same body it always has.
      const result = await call((client) =>
        client.acceptCaseJob(
          caseId,
          'packet_assembly',
          Object.keys(outputOptions).length > 0 ? { outputOptions } : undefined,
        ),
      );
      if (result.ok) {
        // 202 either way: a fresh job, or the one already in flight — the
        // API's one-active-job rule makes re-pressing the button safe.
        setAssembly({ phase: 'running', jobId: result.value.id });
      }
    } catch {
      setActivity('');
      setActionError('Could not start assembly. Please try again.');
      setAssembly({ phase: 'idle' });
    }
  };

  /**
   * The review's poll loop — the assembly loop's shape, for the assembly
   * loop's reasons, settling into {@link Review}'s own states. Kept separate
   * rather than generalised: the two jobs can run at once, and each effect's
   * lifetime is exactly its own phase.
   */
  useEffect(() => {
    if (review.phase !== 'running') {
      return;
    }
    const jobId = review.jobId;
    let cancelled = false;
    const check = async () => {
      try {
        const result = await call((client) => client.getCaseJob(caseId, jobId));
        if (cancelled || !result.ok) {
          return;
        }
        const job = result.value;
        if (job.status === 'succeeded') {
          const outcome = decodeReviewOutcome(job.result);
          setReview(
            outcome.outcome === 'blocked'
              ? { phase: 'blocked', problems: outcome.problems }
              : { phase: 'reviewed', report: outcome.report },
          );
        } else if (job.status === 'failed') {
          setReview({
            phase: 'failed',
            message: job.failure?.message ?? 'The review did not finish. Try again in a moment.',
          });
        }
      } catch {
        // A dropped poll is not a failed job; the next tick asks again.
      }
    };
    void check();
    const timer = setInterval(() => {
      void check();
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [review, call, caseId]);

  const runReview = async () => {
    if (review.phase === 'running') {
      return;
    }
    setActionError(null);
    try {
      const result = await call((client) => client.acceptCaseJob(caseId, 'petition_review'));
      if (result.ok) {
        // Same 202-either-way idempotency as assembly: one active review per
        // case, and re-pressing the button re-attaches to it.
        setReview({ phase: 'running', jobId: result.value.id });
      }
    } catch {
      setActionError('Could not start the review. Please try again.');
      setReview({ phase: 'idle' });
    }
  };

  const download = async (entry: Packet) => {
    setActionError(null);
    setBusyId(entry.id);
    try {
      // Minted on press, never on render — the URL is a short-lived bearer
      // capability, exactly as the document download's is.
      const result = await call((client) => client.getPacketUrl(caseId, entry.id));
      if (result.ok) {
        if (openDownload(result.value.url, entry.fileName)) {
          setActivity(`Opened ${entry.fileName}.`);
        } else {
          setActionError(`Could not open ${entry.fileName} — this needs a web browser.`);
        }
      }
    } catch {
      setActionError(`Could not prepare ${entry.fileName} for download. Please try again.`);
    } finally {
      setBusyId((current) => (current === entry.id ? null : current));
    }
  };

  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };
  const danger = { color: theme.colors.danger, fontFamily: theme.typography.body };
  const ink = { color: theme.colors.ink, fontFamily: theme.typography.body };

  const statusText =
    activity !== '' ? activity : list.kind === 'loading' ? 'Loading this case’s packets…' : '';

  // One assertive region, whatever went wrong most recently wins: an action
  // error, a failed job's own words (either job's), or the list failing to
  // load.
  const assertiveText =
    actionError ??
    (assembly.phase === 'failed'
      ? assembly.message
      : review.phase === 'failed'
        ? review.message
        : list.kind === 'error'
          ? list.message
          : '');

  return (
    <CaseColumn>
      <Heading level={1}>Filing packet</Heading>
      <Text style={[styles.body, muted]}>
        {`Assembles the full individual Chapter ${chapter} set — the petition, every schedule, the declarations, the statement of financial affairs${
          chapter === 13 ? ', the Chapter 13 plan (Official Form 113)' : ''
        } and the creditor matrix — into one download of filed-ready PDFs. Assembly first checks the case is complete, and refuses with a list of what to fix rather than producing a partial packet.`}
      </Text>

      <OutputOptionsPanel
        value={options}
        onChange={setOptions}
        disabled={assembly.phase === 'running'}
        amendment={caseFiled}
        forms={
          formOptions.length > 0
            ? { options: formOptions, selected: selectedForms, onChange: setSelectedForms }
            : undefined
        }
      />

      {/* One always-present live region per urgency — the documents screen's
          rule, for the documents screen's reason. */}
      <LiveStatus live="polite" tone={muted}>
        {statusText}
      </LiveStatus>
      <LiveStatus live="assertive" tone={danger}>
        {assertiveText}
      </LiveStatus>

      <View style={styles.actions}>
        <Button
          size="sm"
          onPress={assemble}
          disabled={assembly.phase === 'running'}
          aria-label={`Assemble the Chapter ${chapter} filing packet for this case`}
        >
          {assembly.phase === 'running' ? 'Assembling…' : 'Assemble packet'}
        </Button>
      </View>

      {assembly.phase === 'blocked' ? (
        <View>
          <Heading level={2}>The case is not ready to file</Heading>
          <Text style={[styles.body, muted]}>
            Nothing was produced — a packet with a schedule missing is worse than none. Fix the
            items below, then assemble again.
          </Text>
          <View role="list" style={styles.list}>
            {assembly.problems.map((problem, index) => (
              <View role="listitem" key={`${problem.source}-${index}`} style={styles.problem}>
                <Text style={[styles.problemSource, ink]}>{describeSource(problem.source)}</Text>
                <Text style={[styles.body, muted]}>{problem.message}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <Heading level={2}>Assembled packets</Heading>
      {list.kind === 'ready' ? (
        list.packets.length === 0 ? (
          <Text style={[styles.body, muted]}>
            No packet has been assembled yet. When one is, every version stays available here.
          </Text>
        ) : (
          <View role="list" style={styles.list}>
            {list.packets.map((entry) => {
              const optionsLabel = describePacketOptions(entry.options);
              return (
                <View role="listitem" key={entry.id} style={styles.row}>
                  <View style={styles.rowHeader}>
                    <Text style={[styles.rowTitle, ink]}>{entry.fileName}</Text>
                    {optionsLabel !== null ? (
                      <Badge style={badgeInRow} intent="neutral" size="sm">
                        {optionsLabel}
                      </Badge>
                    ) : null}
                  </View>
                  <Text style={[styles.body, muted]}>
                    Assembled {entry.createdAt.slice(0, 10)} · {formatSize(entry.byteSize)} ·{' '}
                    {entry.creditorCount} creditors on the matrix
                  </Text>
                  <View style={styles.actions}>
                    <Button
                      size="sm"
                      intent="secondary"
                      disabled={busyId === entry.id}
                      onPress={() => {
                        void download(entry);
                      }}
                      aria-label={`Download the packet assembled ${entry.createdAt.slice(0, 10)}`}
                    >
                      {busyId === entry.id ? 'Preparing…' : 'Download'}
                    </Button>
                  </View>
                </View>
              );
            })}
          </View>
        )
      ) : (
        <Text style={[styles.body, muted]}>
          {list.kind === 'loading' ? 'Loading…' : `${list.message} Reload the page to try again.`}
        </Text>
      )}

      <FilingSetPanel caseId={caseId} reloadKey={filingSetKey} />

      <FilingApprovalPanel caseId={caseId} reloadKey={filingSetKey} />

      <Heading level={2}>AI review</Heading>
      <Text style={[styles.body, muted]}>
        A second set of eyes on the assembled packet: Claude reads the filled forms and flags
        inconsistencies, missing-looking answers and arithmetic that does not hold. Findings are
        advisory — nothing is changed and nothing is blocked; you dispose of each one.
      </Text>
      <View style={styles.actions}>
        <Button
          size="sm"
          intent="secondary"
          onPress={() => {
            void runReview();
          }}
          disabled={review.phase === 'running'}
          aria-label="Run the AI review of the assembled packet"
        >
          {review.phase === 'running' ? 'Reviewing…' : 'Run AI review'}
        </Button>
      </View>
      {/* The polite region the poll narrates into, always present. */}
      <LiveStatus live="polite" tone={muted}>
        {review.phase === 'running' ? 'Reviewing the packet — this can take a minute or two.' : ''}
      </LiveStatus>

      {review.phase === 'blocked' ? (
        <View>
          <Heading level={3}>The packet cannot be reviewed yet</Heading>
          <View role="list" style={styles.list}>
            {review.problems.map((problem, index) => (
              <View role="listitem" key={`${problem.source}-${index}`} style={styles.problem}>
                <Text style={[styles.problemSource, ink]}>{describeSource(problem.source)}</Text>
                <Text style={[styles.body, muted]}>{problem.message}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {review.phase === 'reviewed' ? (
        review.report.findings.length === 0 ? (
          <Text style={[styles.body, muted]}>
            The review found nothing to flag. A clean result is the expected outcome for a
            consistent case — it is not a guarantee.
          </Text>
        ) : (
          <View role="list" style={styles.list}>
            {review.report.findings.map((finding, index) => (
              <View
                role="listitem"
                key={`${finding.form}-${finding.line}-${index}`}
                style={styles.problem}
              >
                <View style={styles.findingHeader}>
                  <Badge style={badgeInRow} intent={SEVERITY_INTENT[finding.severity]} size="sm">
                    {SEVERITY_LABEL[finding.severity]}
                  </Badge>
                  <Text style={[styles.problemSource, ink]}>
                    {describeSource(finding.form)}
                    {finding.line !== '' ? ` · ${finding.line}` : ''}
                  </Text>
                </View>
                <Text style={[styles.body, muted]}>{finding.message}</Text>
              </View>
            ))}
          </View>
        )
      ) : null}
    </CaseColumn>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    marginTop: spacing.sm,
  },
  body: {
    fontSize: fontSizes.body,
    lineHeight: 24,
  },
  findingHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  list: {
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  problem: {
    gap: spacing.xs / 2,
  },
  problemSource: {
    fontSize: fontSizes.label,
    fontWeight: '600',
  },
  row: {
    gap: spacing.xs / 2,
  },
  rowHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  rowTitle: {
    fontSize: fontSizes.body,
    fontWeight: '600',
  },
});
