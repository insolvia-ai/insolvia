import { Field } from '@insolvia-ai/design-system';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fontSizes, radii, spacing, useTheme } from '@/theme';

/**
 * Linear's settings layout, measured from its profile page: rows in a raised
 * card, the label and hint on the left, the control on the right, a 0.5px
 * rule between rows inset 16 from both edges.
 *
 * App-local, not the design system's: it is a screen layout made of the
 * package's own Field parts, and marketing has no settings to lay out.
 */
export function SettingsGroup({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View
      style={[
        styles.group,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.line,
          boxShadow: `0px 0.5px 1px 1px rgba(0, 0, 0, ${theme.scheme === 'dark' ? 0.3 : 0.04})`,
        },
      ]}
    >
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? (
            <View aria-hidden style={[styles.rule, { backgroundColor: theme.colors.line }]} />
          ) : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

interface SettingsFieldProps {
  /** The field's name, as `Field.Root` takes it. */
  readonly name: string;
  readonly label: string;
  readonly hint?: string | undefined;
  /** The validation message, when there is one; marks the field invalid. */
  readonly error?: string | undefined;
  /** The control: an `Input`, `Select`, … — it reads the Field's ids itself. */
  readonly children: ReactNode;
  /** Label above a full-width control — for a `Textarea`, which wants the width. */
  readonly stacked?: boolean;
}

/**
 * One labelled control as a settings row. The row IS the `Field.Root`, so the
 * label, hint and error stay wired to the control exactly as in a stacked
 * form; only the layout differs.
 */
export function SettingsField({
  name,
  label,
  hint,
  error,
  children,
  stacked = false,
}: SettingsFieldProps) {
  return (
    <Field.Root
      name={name}
      invalid={error !== undefined}
      style={stacked ? styles.stacked : styles.row}
    >
      {/* The row's text column grows sideways; stacked, it must not grow downward. */}
      <View style={stacked ? styles.stackedText : styles.text}>
        <Field.Label>{label}</Field.Label>
        {hint === undefined ? null : <Field.Description>{hint}</Field.Description>}
        {error === undefined ? null : <Field.Error match>{error}</Field.Error>}
      </View>
      {stacked ? children : <View style={styles.control}>{children}</View>}
    </Field.Root>
  );
}

interface SettingsRowProps {
  /** Text, or an element — a `Heading` when the row titles a section. */
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  /** What sits on the right: a value, a button, nothing. */
  readonly children?: ReactNode;
}

/** A settings row with no form control — a value to read, or an action. */
export function SettingsRow({ label, hint, children }: SettingsRowProps) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        {typeof label === 'string' ? (
          <Text
            style={[styles.label, { color: theme.colors.ink, fontFamily: theme.typography.body }]}
          >
            {label}
          </Text>
        ) : (
          label
        )}
        {hint === undefined ? null : (
          <Text
            style={[styles.hint, { color: theme.colors.muted, fontFamily: theme.typography.body }]}
          >
            {hint}
          </Text>
        )}
      </View>
      {children === undefined ? null : <View style={styles.trailing}>{children}</View>}
    </View>
  );
}

/** The group's last row: its buttons, right-aligned, as one footer. */
export function SettingsActions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
  },
  group: {
    borderRadius: radii.lg,
    borderWidth: 0.5,
    marginBottom: spacing.lg,
  },
  // Inset 16 from each edge, as Linear's `li::after`.
  rule: { height: 0.5, marginHorizontal: spacing.md },
  row: {
    alignItems: 'center',
    // Stacks on a narrow screen: the control drops under its label.
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    minHeight: 64,
    padding: spacing.md,
  },
  stacked: { gap: spacing.sm, padding: spacing.md },
  stackedText: { gap: 2 },
  text: { flexBasis: 220, flexGrow: 1, flexShrink: 1, gap: 2 },
  control: { flexBasis: 240, flexGrow: 0, flexShrink: 1, maxWidth: 320, width: '100%' },
  trailing: { alignItems: 'flex-end', flexShrink: 1, marginLeft: 'auto' },
  label: { fontSize: fontSizes.label, fontWeight: '500', lineHeight: 18 },
  hint: { fontSize: fontSizes.caption, lineHeight: 16 },
});
