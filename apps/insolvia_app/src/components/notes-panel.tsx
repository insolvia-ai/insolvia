import { ApiValidationException, permits } from '@insolvia-ai/api-client';
import type { Note } from '@insolvia-ai/api-client';
import { Button, Comment, Field, Textarea } from '@insolvia-ai/design-system';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useMe } from '@/api/me';
import { useApi } from '@/api/use-api';
import { fontSizes, spacing, useTheme } from '@/theme';
import { LiveStatus } from '@/components/live-status';

/**
 * Free-text notes, on a case or on one of its forms (issue 14.5 / #357).
 *
 * DELIBERATELY CONTROLLED, not self-fetching: both call sites already read
 * the case's whole note list for their own reasons — the case overview shows
 * everything, the forms hub needs every row's count — so a second listNotes
 * per mount here would be a request this screen does not need. The caller
 * owns `notes` and re-reads after `onChanged`; this component only writes.
 *
 * `formSeries`, present, does two things: a note ADDED here is anchored to
 * that form (never asked — the panel is already scoped to it), and the
 * anchor badge on each row is hidden, since every row already shares it.
 * Absent (the case overview's whole-case feed), a note added here is
 * case-level, and any anchored note in `notes` shows which form it concerns.
 */
export interface NotesPanelProps {
  readonly caseId: string;
  readonly notes: readonly Note[];
  readonly formSeries?: string;
  /** Re-read the note list — called after every successful add, edit and delete. */
  readonly onChanged: () => void;
}

/** `"form/b106g"` → `"B106G"` — the same short form the forms hub and the
 * case overview's own problem list already print (see `sourceLabel` in
 * `screens/case-overview`, which this mirrors rather than imports: a
 * component does not reach into a screen for a three-line formatter). */
function anchorLabel(series: string): string {
  return series.startsWith('form/') ? series.slice('form/'.length).toUpperCase() : series;
}

export function NotesPanel({ caseId, notes, formSeries, onChanged }: NotesPanelProps) {
  const theme = useTheme();
  const { call } = useApi();
  const me = useMe();

  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const subject = me.kind === 'ready' ? me.principal.subject : undefined;
  const firm = me.kind === 'ready' ? me.principal.firm : undefined;
  // Fail closed exactly as the server does: no firm answer yet, no button.
  const mayAdd = firm != null && permits(firm.permissions.notes, 'add_edit');
  const isAdmin = firm?.isAdmin ?? false;
  const mayEdit = (note: Note) => mayAdd && (isAdmin || note.author_subject === subject);

  const muted = { color: theme.colors.muted, fontFamily: theme.typography.body };

  const handleAdd = async () => {
    const text = draft.trim();
    if (text === '') return;
    setAdding(true);
    setError(null);
    try {
      const result = await call((client) =>
        client.addNote(
          caseId,
          formSeries === undefined ? { text } : { text, form_series: formSeries },
        ),
      );
      if (result.ok) {
        setDraft('');
        onChanged();
      }
    } catch (cause) {
      setError(
        cause instanceof ApiValidationException
          ? (cause.fields.text ?? 'Could not save that note.')
          : 'Could not save that note. Try again.',
      );
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (note: Note) => {
    setEditingId(note.id);
    setEditingText(note.text ?? '');
    setError(null);
  };

  const handleSaveEdit = async (note: Note) => {
    const text = editingText.trim();
    if (text === '') return;
    setBusyId(note.id);
    setError(null);
    try {
      // PUT replaces the record whole, so the anchor has to be sent back
      // explicitly — THE NOTE'S OWN `form_series`, never this panel's
      // `formSeries` prop. On the case overview `formSeries` is undefined
      // for every note; sending that through unchanged would silently strip
      // the anchor off a form-anchored note the first time someone edited it
      // from the whole-case feed rather than from the form's own panel.
      const result = await call((client) =>
        client.putNote(caseId, note.id, { text, form_series: note.form_series }),
      );
      if (result.ok) {
        setEditingId(null);
        onChanged();
      }
    } catch (cause) {
      setError(
        cause instanceof ApiValidationException
          ? (cause.fields.text ?? 'Could not save that note.')
          : 'Could not save that note. Try again.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (noteId: string) => {
    setBusyId(noteId);
    setError(null);
    try {
      const result = await call((client) => client.deleteNote(caseId, noteId));
      if (result.ok) onChanged();
    } catch {
      setError('Could not remove that note. Try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.panel}>
      {error === null ? null : (
        <LiveStatus
          live="assertive"
          tone={[styles.error, { color: theme.colors.danger, fontFamily: theme.typography.body }]}
        >
          {error}
        </LiveStatus>
      )}

      {notes.length === 0 ? (
        <Text style={[styles.empty, muted]}>No notes yet.</Text>
      ) : (
        // The design system's comment thread: one card, a hairline between
        // notes, author and time over each body. Edit and Delete ride under
        // the text, since `Comment.Item` has no actions slot of its own.
        <Comment.Thread>
          {notes.map((note) => {
            const editingThis = editingId === note.id;
            const anchor =
              formSeries === undefined && note.form_series != null
                ? ` · ${anchorLabel(note.form_series)}`
                : '';
            return (
              <Comment.Item
                key={note.id}
                author={note.author_name ?? 'Someone'}
                time={`${note.created_at.slice(0, 10)}${anchor}`}
                dateTime={note.created_at}
                edited={note.updated_at !== note.created_at}
              >
                {editingThis ? (
                  <View style={styles.editForm}>
                    <Field.Root name={`note-${note.id}`}>
                      <Field.Label>Note</Field.Label>
                      <Textarea value={editingText} onValueChange={setEditingText} />
                    </Field.Root>
                    <View style={styles.rowActions}>
                      <Button
                        size="sm"
                        onPress={() => void handleSaveEdit(note)}
                        disabled={busyId === note.id}
                      >
                        Save
                      </Button>
                      <Button size="sm" intent="secondary" onPress={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </View>
                  </View>
                ) : (
                  <View style={styles.noteBody}>
                    <Text
                      style={[
                        styles.body,
                        { color: theme.colors.ink, fontFamily: theme.typography.body },
                      ]}
                    >
                      {note.text}
                    </Text>
                    {mayEdit(note) ? (
                      <View style={styles.rowActions}>
                        <Button
                          size="sm"
                          intent="ghost"
                          aria-label="Edit note"
                          onPress={() => startEdit(note)}
                          disabled={busyId === note.id}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          intent="ghost"
                          aria-label="Delete note"
                          onPress={() => void handleDelete(note.id)}
                          disabled={busyId === note.id}
                        >
                          Delete
                        </Button>
                      </View>
                    ) : null}
                  </View>
                )}
              </Comment.Item>
            );
          })}
        </Comment.Thread>
      )}

      {mayAdd ? (
        <Comment.Composer
          aria-label="Add a note"
          placeholder="Leave a note…"
          author={firm?.displayName?.trim() || 'You'}
          value={draft}
          onValueChange={setDraft}
          onSubmit={() => {
            if (!adding) void handleAdd();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The thread's own body size: 15 on a 24 line.
  body: {
    fontSize: fontSizes.body,
    lineHeight: 24,
  },
  editForm: {
    gap: spacing.sm,
  },
  empty: {
    fontSize: fontSizes.label,
  },
  error: {
    fontSize: fontSizes.label,
  },
  noteBody: { gap: spacing.xs },
  panel: {
    gap: spacing.md,
  },
  rowActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
