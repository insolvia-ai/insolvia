import {
  ApiException,
  ApiValidationException,
  CASE_TRANSITIONS,
  FILING_WORKER_ACTOR,
  isFiledStatus,
  permits,
} from '@insolvia-ai/api-client';
import type {
  Case,
  CaseStatus,
  CaseLifecycleEvent,
  Document,
  FirmColleague,
  UpdateCaseChanges,
} from '@insolvia-ai/api-client';
import {
  AlertDialog,
  Button,
  Comment,
  DateInput,
  Dropdown,
  Field,
  Input,
} from '@insolvia-ai/design-system';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useMembership } from '@/api/me';
import { useApi } from '@/api/use-api';
import { useCase } from '@/components/case-shell';
import { CASE_STATUS_LABEL, serverMessage } from '@/components/case-status';
import { LiveStatus } from '@/components/live-status';
import { fontSizes, spacing, useTheme } from '@/theme';

/** The four docket facts this panel edits, keyed as the case carries them. */
const DOCKET_FIELDS = [
  {
    key: 'caseNumber',
    wire: 'case_number',
    label: 'Case number',
    hint: 'As the notice of filing prints it, e.g. 8:26-bk-01234.',
  },
  { key: 'judge', wire: 'judge', label: 'Judge', hint: null },
  { key: 'trustee', wire: 'trustee', label: 'Trustee', hint: null },
  {
    key: 'officeFileNumber',
    wire: 'office_file_number',
    label: 'Office file number',
    hint: 'The firm’s own number for this matter.',
  },
] as const;

type DocketKey = (typeof DOCKET_FIELDS)[number]['key'];
type Docket = Record<DocketKey, string>;

/** What a move is called on its button — the act, not the destination. */
const MOVE_LABEL: Readonly<Record<CaseStatus, string>> = {
  intake: 'Move to intake',
  ready_to_file: 'Mark ready to file',
  filed: 'Mark filed',
  discharged: 'Record discharge',
  dismissed: 'Record dismissal',
  closed: 'Record case closed',
};

function docketOf(matter: Case): Docket {
  return {
    caseNumber: matter.caseNumber ?? '',
    judge: matter.judge ?? '',
    trustee: matter.trustee ?? '',
    officeFileNumber: matter.officeFileNumber ?? '',
  };
}

/** The move a case's header offers as its one button, when there is one. */
const PRIMARY_MOVE: Readonly<Record<CaseStatus, CaseStatus | null>> = {
  intake: 'ready_to_file',
  // Filing needs a case number and a date, so it is a form, not a button:
  // `RecordFiling`.
  ready_to_file: null,
  filed: 'discharged',
  discharged: 'closed',
  dismissed: 'closed',
  closed: null,
};

/**
 * The case's lifecycle — its moves, docket facts, history and the three acts
 * on the matter as a whole (archive, copy, delete) — as ONE piece of state
 * that the overview hands to the places each part now lives: the header
 * (`CaseActions`), the "Record the filing" card (`RecordFiling`), the details
 * sidebar (`DocketFields`) and the activity feed (`HistoryActivity`).
 *
 * THE MOVES ARE THE SERVER'S MAP (`CASE_TRANSITIONS`), so a control is only
 * ever offered for a move that will land; the server still decides, and its
 * refusal is shown as it comes. DELETE IS A FIRM ADMIN'S, AND ONLY FOR A CASE
 * THAT NEVER REACHED THE COURT — absent otherwise rather than refused after
 * the fact, and it asks first because there is no undo in the product.
 */
export function useLifecycle(colleagues: readonly FirmColleague[]) {
  const router = useRouter();
  const { call } = useApi();
  const { caseId, matter, reload } = useCase();
  const membership = useMembership();

  const [docket, setDocket] = useState<Docket>(() => docketOf(matter));
  const [filedOn, setFiledOn] = useState(matter.filedAt ?? '');
  const [history, setHistory] = useState<readonly CaseLifecycleEvent[] | null>(null);
  const [receipts, setReceipts] = useState<readonly Document[]>([]);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const mayEdit = membership != null && permits(membership.permissions.cases, 'add_edit');
  const mayCopy = mayEdit && permits(membership.permissions.clients, 'view_only');
  const mayDelete = mayEdit && membership.isAdmin && !isFiledStatus(matter.status);

  useEffect(() => {
    setDocket(docketOf(matter));
    setFiledOn(matter.filedAt ?? '');
  }, [matter]);

  const loadHistory = useCallback(async () => {
    try {
      const result = await call((client) => client.listCaseLifecycle(caseId));
      if (result.ok) setHistory(result.value);
    } catch {
      setHistory([]);
    }
  }, [call, caseId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // The court-filing receipt the filing worker stores with the case (ADR
  // 0024 PR 8): a `court_notice` document, shown once the case is filed.
  const filed = isFiledStatus(matter.status);
  useEffect(() => {
    if (!filed) return;
    let live = true;
    void (async () => {
      try {
        const result = await call((client) => client.listDocuments(caseId));
        if (live && result.ok) {
          setReceipts(
            result.value.filter(
              (d) =>
                d.status === 'stored' &&
                d.kind === 'court_notice' &&
                d.fileName === RECEIPT_FILE_NAME,
            ),
          );
        }
      } catch {
        // The receipt line is a convenience; the documents screen lists it too.
      }
    })();
    return () => {
      live = false;
    };
  }, [call, caseId, filed]);

  const nameOf = (subject: string) =>
    subject === FILING_WORKER_ACTOR
      ? 'Insolvia’s filing service'
      : (colleagues.find((colleague) => colleague.subject === subject)?.displayName ?? subject);

  /** The docket fields as a PATCH: what changed, blanks as `null` (clear). */
  const docketChanges = (): UpdateCaseChanges => {
    const before = docketOf(matter);
    const changes: Partial<Record<(typeof DOCKET_FIELDS)[number]['wire'], string | null>> = {};
    for (const field of DOCKET_FIELDS) {
      const next = docket[field.key].trim();
      if (next !== before[field.key]) changes[field.wire] = next === '' ? null : next;
    }
    return changes;
  };

  const save = async (changes: UpdateCaseChanges, done: string) => {
    setBusy(true);
    setErrors({});
    setStatus('Saving…');
    try {
      const result = await call((client) => client.updateCase(caseId, changes));
      if (!result.ok) return;
      setStatus(done);
      await Promise.all([reload(), loadHistory()]);
    } catch (cause) {
      if (cause instanceof ApiValidationException) {
        setErrors(cause.fields);
        setStatus('Some answers need attention.');
      } else if (cause instanceof ApiException && cause.statusCode === 409) {
        setStatus(serverMessage(cause, 'That move is not possible from here.'));
      } else {
        setStatus('Could not save. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const act = async (run: () => Promise<void>, failed: string) => {
    setBusy(true);
    setStatus('Working…');
    try {
      await run();
    } catch (cause) {
      setStatus(
        cause instanceof ApiException && (cause.statusCode === 409 || cause.statusCode === 403)
          ? serverMessage(cause, failed)
          : failed,
      );
    } finally {
      setBusy(false);
    }
  };

  const move = (to: CaseStatus) =>
    save({ status: to }, `Now ${CASE_STATUS_LABEL[to].toLowerCase()}`);

  /** Filing in one request: the move with the number and date it needs. */
  const markFiled = () => {
    const changes: Record<string, unknown> = { ...docketChanges(), status: 'filed' };
    if (filedOn !== '' && filedOn !== (matter.filedAt ?? '')) changes.filed_at = filedOn;
    return save(changes as UpdateCaseChanges, 'Now filed');
  };

  const archive = (archived: boolean) =>
    act(async () => {
      const result = await call((client) => client.setCaseArchived(caseId, archived));
      if (!result.ok) return;
      setStatus(
        archived ? 'Archived — it has left the working list.' : 'Restored to the working list.',
      );
      await reload();
    }, 'Could not change the archive. Try again.');

  const copy = () =>
    act(async () => {
      const result = await call((client) => client.copyCase(caseId));
      if (result.ok) router.push(`/cases/${result.value.id}`);
    }, 'Could not copy this case. Try again.');

  const remove = () =>
    act(async () => {
      const result = await call((client) => client.deleteCase(caseId));
      if (result.ok) router.replace('/cases');
    }, 'Could not delete this case. Try again.');

  return {
    caseId,
    matter,
    mayEdit,
    mayCopy,
    mayDelete,
    busy,
    status,
    errors,
    history,
    receipts,
    docket,
    setDocket,
    filedOn,
    setFiledOn,
    nameOf,
    docketChanges,
    save,
    move,
    markFiled,
    archive,
    copy,
    remove,
  };
}

export type Lifecycle = ReturnType<typeof useLifecycle>;

/**
 * The header's controls: the one next move as a button, and everything else
 * a case can do — other moves, archive, copy, delete — behind "⋯". The rare
 * acts used to sit mid-page between the docket and the notes.
 */
export function CaseActions({ life }: { life: Lifecycle }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { matter, mayEdit, mayCopy, mayDelete, busy } = life;
  if (!mayEdit) return null;

  const primary = PRIMARY_MOVE[matter.status];
  // `filed` is a form (RecordFiling) except as a reopening, where the case
  // already carries its number and date.
  const others = CASE_TRANSITIONS[matter.status].filter(
    (to) => to !== primary && (to !== 'filed' || matter.status === 'closed'),
  );

  return (
    <View style={styles.headerActions}>
      {primary !== null && CASE_TRANSITIONS[matter.status].includes(primary) ? (
        <Button size="sm" disabled={busy} onPress={() => void life.move(primary)}>
          {MOVE_LABEL[primary]}
        </Button>
      ) : null}

      <Dropdown.Root open={open} onOpenChange={setOpen}>
        <Pressable
          accessibilityRole="button"
          aria-label="More actions"
          aria-haspopup="menu"
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          onPress={() => setOpen(!open)}
          style={({ hovered, pressed }) => [
            styles.more,
            { borderRadius: theme.radii.md },
            hovered || pressed || open ? { backgroundColor: theme.colors.surfaceAlt } : null,
          ]}
        >
          <Text aria-hidden style={[styles.moreGlyph, { color: theme.colors.muted }]}>
            ⋯
          </Text>
        </Pressable>
        <Dropdown.Content style={styles.menu}>
          {others.map((to) => (
            <Dropdown.Item key={to} disabled={busy} onSelect={() => void life.move(to)}>
              {matter.status === 'closed' && to === 'filed'
                ? 'Reopen case'
                : matter.status === 'ready_to_file' && to === 'intake'
                  ? 'Move back to intake'
                  : MOVE_LABEL[to]}
            </Dropdown.Item>
          ))}
          {others.length > 0 ? <Dropdown.Divider /> : null}
          <Dropdown.Item
            disabled={busy}
            onSelect={() => void life.archive(matter.archivedAt === undefined)}
          >
            {matter.archivedAt === undefined ? 'Archive case' : 'Restore to working list'}
          </Dropdown.Item>
          {mayCopy ? (
            <Dropdown.Item disabled={busy} onSelect={() => void life.copy()}>
              Copy to a new case
            </Dropdown.Item>
          ) : null}
          {mayDelete ? (
            <>
              <Dropdown.Divider />
              <Dropdown.Item disabled={busy} onSelect={() => setConfirmDelete(true)}>
                Delete case
              </Dropdown.Item>
            </>
          ) : null}
        </Dropdown.Content>
      </Dropdown.Root>

      <AlertDialog.Root
        open={confirmDelete}
        onOpenChange={(next) => {
          if (!next) setConfirmDelete(false);
        }}
      >
        <AlertDialog.Popup>
          <AlertDialog.Title>Delete this case?</AlertDialog.Title>
          <AlertDialog.Description>
            The case, its debtors, schedules and documents disappear from Insolvia for everyone in
            the firm. Nothing is erased from the firm’s records, but there is no way to bring it
            back from here. A case that has been filed cannot be deleted — archive it instead.
          </AlertDialog.Description>
          <View style={styles.actions}>
            <Button
              size="sm"
              intent="danger"
              disabled={busy}
              onPress={() => {
                setConfirmDelete(false);
                void life.remove();
              }}
            >
              Delete
            </Button>
            <AlertDialog.Close>Cancel</AlertDialog.Close>
          </View>
        </AlertDialog.Popup>
      </AlertDialog.Root>
    </View>
  );
}

/** What the header's moves and the docket report, announced. */
export function LifecycleStatus({ life }: { life: Lifecycle }) {
  const theme = useTheme();
  return (
    <LiveStatus
      live={life.status.includes('attention') ? 'assertive' : 'polite'}
      tone={{ color: theme.colors.muted, fontFamily: theme.typography.body }}
    >
      {life.status}
    </LiveStatus>
  );
}

/**
 * Filing, on a case that is ready: the two facts the court gives back and the
 * move that needs them, in one request. The server names a missing one, and
 * its message lands under that field.
 */
export function RecordFiling({ life }: { life: Lifecycle }) {
  const { errors, busy } = life;
  return (
    <View style={styles.fields}>
      <Field.Root name="case_number" invalid={Boolean(errors.case_number)}>
        <Field.Label>Case number</Field.Label>
        <Input
          value={life.docket.caseNumber}
          disabled={busy}
          onValueChange={(next) => life.setDocket((current) => ({ ...current, caseNumber: next }))}
        />
        <Field.Description>
          As the notice of filing prints it, e.g. 8:26-bk-01234.
        </Field.Description>
        {errors.case_number ? <Field.Error match>{errors.case_number}</Field.Error> : null}
      </Field.Root>
      <Field.Root name="filed_at" invalid={Boolean(errors.filed_at)}>
        <Field.Label>Petition filed on</Field.Label>
        <DateInput
          value={life.filedOn}
          disabled={busy}
          onValueChange={(next, dateStatus) => {
            if (dateStatus !== 'incomplete') life.setFiledOn(next);
          }}
        />
        <Field.Description>
          The order for relief in a voluntary case. Deadlines count from it.
        </Field.Description>
        {errors.filed_at ? <Field.Error match>{errors.filed_at}</Field.Error> : null}
      </Field.Root>
      <View style={styles.actions}>
        <Button size="sm" disabled={busy} onPress={() => void life.markFiled()}>
          Mark filed
        </Button>
      </View>
    </View>
  );
}

/**
 * The docket facts, in the details sidebar. The firm's own file number is
 * there from the start; the court's three appear once the case is filed,
 * because before that there is nothing to type into them.
 */
export function DocketFields({ life }: { life: Lifecycle }) {
  const theme = useTheme();
  const router = useRouter();
  const { matter, errors, busy, mayEdit } = life;
  const filed = isFiledStatus(matter.status);
  const shown = DOCKET_FIELDS.filter((field) => filed || field.key === 'officeFileNumber');
  return (
    <View style={styles.fields}>
      {shown.map((field) => (
        <Field.Root key={field.key} name={field.wire} invalid={Boolean(errors[field.wire])}>
          <Field.Label>{field.label}</Field.Label>
          <Input
            value={life.docket[field.key]}
            disabled={!mayEdit || busy}
            onValueChange={(next) =>
              life.setDocket((current) => ({ ...current, [field.key]: next }))
            }
          />
          {errors[field.wire] ? <Field.Error match>{errors[field.wire]}</Field.Error> : null}
        </Field.Root>
      ))}
      {mayEdit ? (
        <View style={styles.actions}>
          <Button
            size="sm"
            intent="secondary"
            disabled={busy}
            onPress={() => void life.save(life.docketChanges(), 'Docket details saved')}
          >
            Save docket details
          </Button>
        </View>
      ) : null}
      {life.receipts.length > 0 ? (
        <View style={styles.actions}>
          <Text
            style={[styles.help, { color: theme.colors.muted, fontFamily: theme.typography.body }]}
          >
            The court-filing receipt is with the case’s documents.
          </Text>
          <Button
            size="sm"
            intent="secondary"
            onPress={() => router.push(`/cases/${life.caseId}/documents`)}
          >
            View the receipt
          </Button>
        </View>
      ) : null}
    </View>
  );
}

/** Each lifecycle event, as one line of the activity feed. */
export function HistoryActivity({ life }: { life: Lifecycle }) {
  const theme = useTheme();
  if (life.history === null) {
    return (
      <Text style={[styles.help, { color: theme.colors.muted, fontFamily: theme.typography.body }]}>
        Loading…
      </Text>
    );
  }
  return (
    <View role="list" style={styles.list}>
      <View role="listitem">
        <Comment.Activity actor={life.nameOf(life.matter.createdBy)}>
          {`opened the case · ${life.matter.createdAt.slice(0, 10)}`}
        </Comment.Activity>
      </View>
      {life.history.map((event) => (
        <View key={event.recordedAt} role="listitem">
          <Comment.Activity actor={life.nameOf(event.recordedBy)}>
            {`${describeEvent(event)} · ${event.effectiveOn}${
              event.filingId != null ? ' · electronic filing' : ''
            }`}
          </Comment.Activity>
        </View>
      ))}
    </View>
  );
}

/** The worker's receipt (services/filing core/receipt.RECEIPT_FILE_NAME). */
const RECEIPT_FILE_NAME = 'court-filing-receipt.pdf';

/** One lifecycle event as a line: a status move, or a conversion (ADR 0027). */
function describeEvent(event: CaseLifecycleEvent): string {
  if (event.kind === 'conversion') {
    return `converted it from Chapter ${event.fromChapter} to Chapter ${event.toChapter}`;
  }
  if (event.fromStatus != null && event.toStatus != null) {
    const move = `moved it from ${CASE_STATUS_LABEL[event.fromStatus]} to ${CASE_STATUS_LABEL[event.toStatus]}`;
    return event.toStatus === 'filed' && event.chapter != null
      ? `${move} under Chapter ${event.chapter}`
      : move;
  }
  return 'recorded a court ruling';
}

const styles = StyleSheet.create({
  actions: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  fields: { gap: spacing.md },
  headerActions: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs },
  help: { fontSize: fontSizes.label, lineHeight: 20 },
  list: { gap: spacing.sm },
  // Opens under the trigger, right-aligned with it: the trigger sits at the
  // header's right edge, so a left-anchored panel would run off the page.
  menu: { left: 'auto', minWidth: 200, right: 0 },
  more: { alignItems: 'center', height: 28, justifyContent: 'center', width: 28 },
  moreGlyph: { fontSize: fontSizes.body, lineHeight: 20 },
});
