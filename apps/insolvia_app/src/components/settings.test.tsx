import { Input } from '@insolvia-ai/design-system';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { SettingsField, SettingsGroup, SettingsRow } from '@/components/settings';

describe('settings layout', () => {
  it('keeps the label, hint and error wired to the control in the row layout', () => {
    render(
      <SettingsGroup>
        <SettingsField name="bar" label="Bar number" hint="As the court has it." error="Required">
          <Input value="" onValueChange={() => {}} />
        </SettingsField>
      </SettingsGroup>,
    );

    expect(screen.getByLabelText('Bar number')).toBeTruthy();
    expect(screen.getByText('As the court has it.')).toBeTruthy();
    expect(screen.getByText('Required')).toBeTruthy();
  });

  it('draws a rule BETWEEN rows only, hidden from assistive tech', () => {
    const { toJSON } = render(
      <SettingsGroup>
        <SettingsRow label="One" />
        <SettingsRow label="Two" />
        {null}
        <SettingsRow label="Three">
          <Text style={{ fontFamily: 'Inter' }}>value</Text>
        </SettingsRow>
      </SettingsGroup>,
    );

    const rules = JSON.stringify(toJSON()).match(/"aria-hidden":true/g) ?? [];
    expect(rules).toHaveLength(2);
    expect(screen.getByText('Three')).toBeTruthy();
  });
});
