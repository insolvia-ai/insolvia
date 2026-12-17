import {
  COUNSELING_EXEMPTIONS,
  COUNSELING_STATUSES,
  TAX_ID_KINDS,
  VENUE_BASES,
} from '@insolvia-ai/api-client';
import type { Address, DebtorBody, OtherName, PersonName } from '@insolvia-ai/api-client';
import { Button, DateInput, Field, Input, PasswordInput, Select } from '@insolvia-ai/design-system';
import { StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import { fontSizes, spacing, useTheme } from '@/theme';

import { newRowId } from './row-id';

/**
 * B101 Part 1 for one debtor.
 *
 * Every field is optional, matching the API: intake is progressive and a
 * half-finished record must save. So nothing here is marked required and
 * nothing blocks a save — the only errors shown are the ones the server sent
 * back, keyed by the same dotted path the field writes to.
 */

const VENUE_OPTIONS = [
  { value: 'lived_longest_180_days', label: 'Lived here longest in the last 180 days' },
  { value: 'other', label: 'Another reason' },
] as const;

// The four checkboxes of B101 line 15, in the order the form prints them.
const COUNSELING_OPTIONS = [
  { value: 'completed_with_certificate', label: 'Completed — I have the certificate' },
  { value: 'completed_certificate_pending', label: 'Completed — certificate not yet received' },
  { value: 'exigent_circumstances_waiver_requested', label: 'Requesting a 30-day waiver' },
  { value: 'not_required', label: 'Not required' },
] as const;

const EXEMPTION_OPTIONS = [
  { value: 'incapacity', label: 'Incapacity' },
  { value: 'disability', label: 'Disability' },
  { value: 'active_duty', label: 'Active military duty' },
] as const;

// B101 line 3 / B121 lines 2-3 (issue 13.12 / #382).
const TAX_ID_OPTIONS = [
  { value: 'ssn', label: 'Social Security number' },
  { value: 'itin', label: 'Individual Taxpayer Identification Number (ITIN)' },
] as const;

/**
 * Narrow the design system's `string` back to the API's union.
 *
 * `Select` is not generic over its option type, so a picker over a closed set
 * hands back a bare string and the model wants the literal. Checking membership
 * against the api-client's OWN runtime array — rather than casting — means the
 * app cannot drift from the API's enum: a value the server would reject cannot
 * reach the request from here. `undefined` clears the field, which is what an
 * unrecognised value should do rather than being stored.
 *
 * Making `Select` generic would remove this, and is the better fix. It is a
 * design-system change, so it needs its own PR and a version bump.
 */
function narrow<T extends string>(allowed: readonly T[], value: string): T | undefined {
  return (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

export interface DebtorFieldsProps {
  readonly body: DebtorBody;
  readonly onChange: (next: DebtorBody) => void;
  /** Server messages, keyed by the field path they belong to. */
  readonly errors: Readonly<Record<string, string>>;
}

export function DebtorFields({ body, onChange, errors }: DebtorFieldsProps) {
  const theme = useTheme();

  const setName = (part: keyof PersonName, value: string) =>
    onChange({ ...body, name: { ...body.name, [part]: value } });

  const setAddress =
    (which: 'residence_address' | 'mailing_address') => (part: keyof Address, value: string) =>
      onChange({ ...body, [which]: { ...body[which], [part]: value } });

  const setAlias = (id: string | null | undefined, part: keyof OtherName, value: string) =>
    onChange({
      ...body,
      other_names_used: (body.other_names_used ?? []).map((alias) =>
        alias.id === id ? { ...alias, [part]: value } : alias,
      ),
    });

  return (
    <View style={styles.form}>
      <Section title="Name">
        <Text
          style={[styles.help, { color: theme.colors.muted, fontFamily: theme.typography.body }]}
        >
          As it appears on a government-issued picture identification.
        </Text>
        <TextField
          label="First name"
          path="name.given"
          value={body.name?.given ?? undefined}
          onChangeText={(value) => setName('given', value)}
          errors={errors}
        />
        <TextField
          label="Middle name"
          path="name.middle"
          value={body.name?.middle ?? undefined}
          onChangeText={(value) => setName('middle', value)}
          errors={errors}
        />
        <TextField
          label="Last name"
          path="name.surname"
          value={body.name?.surname ?? undefined}
          onChangeText={(value) => setName('surname', value)}
          errors={errors}
        />
        <TextField
          label="Suffix"
          path="name.suffix"
          value={body.name?.suffix ?? undefined}
          onChangeText={(value) => setName('suffix', value)}
          errors={errors}
        />
      </Section>

      <Section title="Other names used in the last 8 years">
        {(body.other_names_used ?? []).length === 0 ? (
          <Text
            style={[styles.help, { color: theme.colors.muted, fontFamily: theme.typography.body }]}
          >
            None recorded. Add one if this person has filed, worked or held accounts under another
            name.
          </Text>
        ) : null}
        {(body.other_names_used ?? []).map((alias, index) => (
          // Errors are looked up by INDEX, not by the row's id. They are
          // different namespaces and mixing them shows nothing: the API keys
          // BODY errors positionally (`other_names_used[0].given`) and
          // PROVENANCE errors by id. Keying these fields by id meant every
          // alias error rendered nowhere — the user saw only "Some answers
          // need attention" with no field flagged, and every autosave after
          // it failed the same way.
          <View key={alias.id} style={styles.aliasRow}>
            <Text
              style={[
                styles.aliasLabel,
                { color: theme.colors.muted, fontFamily: theme.typography.body },
              ]}
            >
              Other name {index + 1}
            </Text>
            <TextField
              label="First name"
              path={`other_names_used[${index}].given`}
              value={alias.given ?? undefined}
              onChangeText={(value) => setAlias(alias.id, 'given', value)}
              errors={errors}
            />
            <TextField
              label="Last name"
              path={`other_names_used[${index}].surname`}
              value={alias.surname ?? undefined}
              onChangeText={(value) => setAlias(alias.id, 'surname', value)}
              errors={errors}
            />
            <TextField
              label="Business name"
              path={`other_names_used[${index}].business_name`}
              value={alias.business_name ?? undefined}
              onChangeText={(value) => setAlias(alias.id, 'business_name', value)}
              errors={errors}
            />
            <Button
              size="sm"
              intent="secondary"
              onPress={() =>
                onChange({
                  ...body,
                  other_names_used: (body.other_names_used ?? []).filter(
                    (candidate) => candidate.id !== alias.id,
                  ),
                })
              }
            >
              {`Remove other name ${index + 1}`}
            </Button>
          </View>
        ))}
        <Button
          size="sm"
          intent="secondary"
          onPress={() =>
            // The id is minted HERE, not by the server — see row-id.ts. Without
            // one the API cannot accept the row at all.
            onChange({
              ...body,
              other_names_used: [...(body.other_names_used ?? []), { id: newRowId() }],
            })
          }
        >
          Add another name
        </Button>
      </Section>

      <Section title="Social Security or taxpayer number">
        {/* The number is MASKED as it is typed (the design system's
            PasswordInput — a secure field with a Show/Hide toggle, so a nine-
            digit number typed once can still be checked) and never shown
            again: after a save the API returns the kind and the last four,
            which is all this screen ever holds. A save that does not touch
            the number echoes that view back and the server keeps what it
            stored; typing a new number replaces it; "Remove" clears it. The
            package's password field asks the browser's password manager for
            a saved credential (it offers no way to decline), which is a
            harmless prompt here and cheaper than a hand-rolled masked input
            that would miss the package's focus ring and a11y work. */}
        <Text
          style={[styles.help, { color: theme.colors.muted, fontFamily: theme.typography.body }]}
        >
          Stored encrypted. Only the last four digits are shown after saving; the full number prints
          on the Statement About Your Social Security Numbers (B121).
        </Text>
        <Field.Root invalid={Boolean(errors['tax_id.kind'])}>
          <Field.Label>Kind of number</Field.Label>
          <Select
            options={TAX_ID_OPTIONS}
            value={body.tax_id?.kind ?? null}
            onValueChange={(next) => {
              const kind = narrow(TAX_ID_KINDS, next);
              onChange({
                ...body,
                tax_id: kind === undefined ? undefined : { ...body.tax_id, kind },
              });
            }}
            placeholder="Choose a kind"
          />
          {errors['tax_id.kind'] ? <Field.Error match>{errors['tax_id.kind']}</Field.Error> : null}
        </Field.Root>
        <Field.Root invalid={Boolean(errors['tax_id.value'] ?? errors.tax_id)}>
          <Field.Label>Number</Field.Label>
          <PasswordInput
            value={body.tax_id?.value ?? ''}
            onValueChange={(value) =>
              onChange({
                ...body,
                // A kind is needed before a number can be sent; default to
                // an SSN, the common case, and let the picker correct it.
                tax_id: { kind: body.tax_id?.kind ?? 'ssn', ...body.tax_id, value },
              })
            }
            placeholder={body.tax_id?.last_four ? `On file, ending ${body.tax_id.last_four}` : ''}
            showLabel="Show number"
            hideLabel="Hide number"
          />
          <Field.Description>
            {body.tax_id?.last_four
              ? `A number ending in ${body.tax_id.last_four} is on file. Type a new one to replace it.`
              : 'Nine digits, with or without dashes.'}
          </Field.Description>
          {(errors['tax_id.value'] ?? errors.tax_id) ? (
            <Field.Error match>{errors['tax_id.value'] ?? errors.tax_id}</Field.Error>
          ) : null}
        </Field.Root>
        {body.tax_id?.last_four ? (
          <Button
            size="sm"
            intent="secondary"
            onPress={() => onChange({ ...body, tax_id: undefined })}
          >
            Remove the stored number
          </Button>
        ) : null}
      </Section>

      <Section title="Where the debtor lives">
        <AddressFields
          which="residence_address"
          address={body.residence_address}
          onChange={setAddress('residence_address')}
          errors={errors}
        />
      </Section>

      <Section title="Mailing address">
        <Text
          style={[styles.help, { color: theme.colors.muted, fontFamily: theme.typography.body }]}
        >
          Only if it is different from the address above.
        </Text>
        <AddressFields
          which="mailing_address"
          address={body.mailing_address}
          onChange={setAddress('mailing_address')}
          errors={errors}
        />
      </Section>

      <Section title="Contact">
        <TextField
          label="Phone"
          path="phone"
          value={body.phone ?? undefined}
          onChangeText={(value) => onChange({ ...body, phone: value })}
          errors={errors}
        />
        <TextField
          label="Mobile"
          path="mobile"
          value={body.mobile ?? undefined}
          onChangeText={(value) => onChange({ ...body, mobile: value })}
          errors={errors}
        />
        <TextField
          label="Email"
          path="email"
          value={body.email ?? undefined}
          onChangeText={(value) => onChange({ ...body, email: value })}
          errors={errors}
        />
      </Section>

      <Section title="Why this district">
        <Field.Root invalid={Boolean(errors['venue.basis'])}>
          <Field.Label>Reason for filing here</Field.Label>
          <Select
            options={VENUE_OPTIONS}
            value={body.venue?.basis ?? null}
            onValueChange={(next) =>
              onChange({
                ...body,
                venue: { ...body.venue, basis: narrow(VENUE_BASES, next) },
              })
            }
            placeholder="Choose a reason"
          />
          {errors['venue.basis'] ? <Field.Error match>{errors['venue.basis']}</Field.Error> : null}
        </Field.Root>
        {body.venue?.basis === 'other' ? (
          <TextField
            label="Explain"
            path="venue.explanation"
            value={body.venue?.explanation ?? undefined}
            onChangeText={(value) =>
              onChange({ ...body, venue: { ...body.venue, explanation: value } })
            }
            errors={errors}
          />
        ) : null}
      </Section>

      <Section title="Credit counseling">
        <Field.Root invalid={Boolean(errors['credit_counseling.status'])}>
          <Field.Label>Briefing status</Field.Label>
          <Select
            options={COUNSELING_OPTIONS}
            value={body.credit_counseling?.status ?? null}
            onValueChange={(next) =>
              onChange({
                ...body,
                credit_counseling: {
                  ...body.credit_counseling,
                  status: narrow(COUNSELING_STATUSES, next),
                },
              })
            }
            placeholder="Choose a status"
          />
          {errors['credit_counseling.status'] ? (
            <Field.Error match>{errors['credit_counseling.status']}</Field.Error>
          ) : null}
        </Field.Root>
        {/* Only the "not required" branch has grounds to give, and the form
            only prints them there. */}
        {body.credit_counseling?.status === 'not_required' ? (
          <Field.Root invalid={Boolean(errors['credit_counseling.exemption_reason'])}>
            <Field.Label>Why not</Field.Label>
            <Select
              options={EXEMPTION_OPTIONS}
              value={body.credit_counseling?.exemption_reason ?? null}
              onValueChange={(next) =>
                onChange({
                  ...body,
                  credit_counseling: {
                    ...body.credit_counseling,
                    exemption_reason: narrow(COUNSELING_EXEMPTIONS, next),
                  },
                })
              }
              placeholder="Choose a reason"
            />
            {errors['credit_counseling.exemption_reason'] ? (
              <Field.Error match>{errors['credit_counseling.exemption_reason']}</Field.Error>
            ) : null}
          </Field.Root>
        ) : null}
      </Section>

      <Section title="Signature">
        <Field.Root invalid={Boolean(errors.signed_at)}>
          <Field.Label>Date signed</Field.Label>
          <DateInput
            value={body.signed_at ?? ''}
            // `incomplete` is IGNORED, and that is what the second argument
            // (design system 0.6.0) exists for. A half-typed date reports `''`,
            // and writing that through would have the debounced autosave clear
            // a date the moment someone edits it — one backspace on a saved
            // 2020-01-15 and it is gone, the box still reading 2020-01-1.
            onValueChange={(next, status) => {
              if (status === 'incomplete') return;
              onChange({ ...body, signed_at: next });
            }}
          />
          <Field.Description>The date on the petition, not today&apos;s date.</Field.Description>
          {errors.signed_at ? <Field.Error match>{errors.signed_at}</Field.Error> : null}
        </Field.Root>
      </Section>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // A REAL HEADING, level 3. An earlier version used a bold `Text` inside a
    // `View` carrying `aria-label`, reasoning that a third level would be
    // structure invented for visual weight. Both halves of that were wrong:
    // `aria-label` on an element with no role is prohibited by ARIA 1.2 and
    // announces nothing, so the eight section titles were invisible to a screen
    // reader — and heading navigation is the primary way one moves through a
    // form this long. `Heading` takes `level` for structure and `size` for
    // appearance precisely so an h3 need not look like one.
    <View style={styles.section}>
      <Heading level={3} size="body">
        {title}
      </Heading>
      {children}
    </View>
  );
}

function AddressFields({
  which,
  address,
  onChange,
  errors,
}: {
  which: 'residence_address' | 'mailing_address';
  address: Address | null | undefined;
  onChange: (part: keyof Address, value: string) => void;
  errors: Readonly<Record<string, string>>;
}) {
  const parts: readonly (readonly [keyof Address, string])[] = [
    ['line1', 'Street'],
    ['line2', 'Apartment, suite or unit'],
    ['city', 'City'],
    ['state', 'State'],
    ['postal_code', 'ZIP code'],
  ];
  return (
    <>
      {parts.map(([part, label]) => (
        <TextField
          key={part}
          label={label}
          path={`${which}.${part}`}
          value={address?.[part] ?? undefined}
          onChangeText={(value) => onChange(part, value)}
          errors={errors}
        />
      ))}
    </>
  );
}

function TextField({
  label,
  path,
  value,
  onChangeText,
  errors,
}: {
  label: string;
  path: string;
  value: string | undefined;
  onChangeText: (value: string) => void;
  errors: Readonly<Record<string, string>>;
}) {
  const message = errors[path];
  return (
    <Field.Root invalid={Boolean(message)}>
      <Field.Label>{label}</Field.Label>
      <Input value={value ?? ''} onValueChange={onChangeText} autoCorrect={false} />
      {message ? <Field.Error match>{message}</Field.Error> : null}
    </Field.Root>
  );
}

const styles = StyleSheet.create({
  aliasLabel: { fontSize: fontSizes.label, fontWeight: '600' },
  aliasRow: { gap: spacing.sm },
  form: { gap: spacing.lg },
  help: { fontSize: fontSizes.label },
  section: { gap: spacing.sm },
});
