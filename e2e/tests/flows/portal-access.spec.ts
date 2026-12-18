import { expect, test } from '@playwright/test';

import { target } from '../../support/env';
import {
  openScratchCase,
  SCRATCH_CLIENT,
  scratchClientLinks,
  searchClientList,
} from '../../support/scratch-case';
import { signIn } from '../../support/sign-in';

/**
 * Staff invite a client to the portal from the client's page, and revoke it
 * (#502) — on the suite's own SCRATCH client, never a seeded one.
 *
 * WHAT ONLY THIS CAN PROVE: that the invite reaches the real user directory
 * (Cognito's AdminCreateUser on the pool) and the real portal-access table,
 * and that the client page reads the result back.
 *
 * REPEATABLE BY DESIGN. Invite then revoke leaves the scratch client revoked;
 * the next run's invite reuses that client's own revoked login (the API's
 * `login_for_existing_account`), so one Cognito account serves every run.
 *
 * DEV ONLY. The scratch address ends in `.test`, which can never be a real
 * mailbox — on a pool that sends through SES, Cognito's invitation mail to
 * it would bounce. A staging run waits for an address that can receive.
 */
const SCRATCH_EMAIL = 'scratch.e2e-suite@insolvia.test';

test.describe('portal access', () => {
  test.skip(target() !== 'dev', 'invites a .test address — dev only');

  test('staff invite the scratch client from their page, then revoke it', async ({ page }) => {
    await signIn(page);
    await openScratchCase(page);
    await searchClientList(page);
    await scratchClientLinks(page).first().click();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: `${SCRATCH_CLIENT.given} ${SCRATCH_CLIENT.surname}`,
      }),
    ).toBeVisible();

    // The address is the record's: give the scratch client one, once.
    if ((await page.getByText(SCRATCH_EMAIL, { exact: true }).count()) === 0) {
      await page.getByRole('button', { name: 'Edit details' }).click();
      await page.getByRole('textbox', { name: 'Email' }).fill(SCRATCH_EMAIL);
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(page.getByText(SCRATCH_EMAIL, { exact: true })).toBeVisible();
    }

    await expect(page.getByRole('heading', { level: 2, name: 'Client portal' })).toBeVisible();
    // An earlier run that failed between the two steps leaves it invited.
    const revoke = page.getByRole('button', { name: 'Revoke access' });
    if (await revoke.isVisible()) {
      await revoke.click();
      await page.getByRole('button', { name: 'Revoke access' }).last().click();
      await expect(page.getByText('Portal access revoked.')).toBeVisible();
    }

    await page.getByRole('button', { name: /^(Invite to the portal|Invite again)$/ }).click();
    await expect(
      page.getByText('Invitation sent.'),
      'inviting should succeed — a refusal here is printed in its place',
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(`Invited at ${SCRATCH_EMAIL}; they have not signed in yet.`),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Revoke access' }).click();
    await page.getByRole('button', { name: 'Revoke access' }).last().click();
    await expect(page.getByText('Portal access revoked.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Invite again' })).toBeVisible();
  });
});
