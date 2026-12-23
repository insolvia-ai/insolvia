import { expect, test } from '@playwright/test';

import { marketingUrl, target } from '../../support/env';

/**
 * The marketing site's waitlist form, submitted from a browser: the page, its
 * server action, and `POST /v1/waitlist` on the API behind it. The field rules
 * are unit-tested on both sides; this proves the three are joined up.
 *
 * In `flows` although it signs nobody in, and LOCAL ONLY: an accepted
 * submission is a row nothing can delete. `flows` is never offered against
 * production, and the skip keeps staging's list free of one per deploy.
 *
 * "You're on the list" means the API answered 201: the action shows its error
 * state for anything else. The one exception is a site started WITHOUT
 * INSOLVIA_API_BASE_URL, which only logs; scripts/isolated-stack/compose.yml
 * sets it.
 */
test.describe('the waitlist form', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(target() !== 'dev', 'writes a waitlist row nothing can delete — local only');
    const origin = marketingUrl();
    test.skip(origin === undefined, 'E2E_MARKETING_URL is unset — no marketing site for this target');
    await page.goto(`${origin}/waitlist`);
  });

  test('puts a visitor on the list', async ({ page }) => {
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Waitlist Probe');
    await page.getByRole('textbox', { name: 'Firm name' }).fill('Probe Law, PLLC');
    await page.getByRole('textbox', { name: 'Work email' }).fill('waitlist-probe@example.test');
    await page
      .getByRole('combobox', { name: /^Current bankruptcy software/ })
      .selectOption('NextChapter');
    await page.getByRole('textbox', { name: /^Anything you want us to know/ }).fill('Hello.');
    await page.getByRole('button', { name: 'Join the waitlist' }).click();

    await expect(
      page.getByRole('heading', { name: 'You’re on the list' }),
      'the API should accept the submission (201) — if not, the form says "Something went wrong"',
    ).toBeVisible();
  });

  test('explains a bad address and keeps what was typed', async ({ page }) => {
    const email = page.getByRole('textbox', { name: 'Work email' });
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Waitlist Probe');
    await page.getByRole('textbox', { name: 'Firm name' }).fill('Probe Law, PLLC');
    // No dot: the browser's own type=email check allows it, the server does not.
    await email.fill('probe@localhost');
    await page.getByRole('button', { name: 'Join the waitlist' }).click();

    await expect(page.getByText("That doesn't look like a valid email address.")).toBeVisible();
    await expect(email).toHaveValue('probe@localhost');
    await expect(page.getByRole('textbox', { name: 'Firm name' })).toHaveValue('Probe Law, PLLC');
  });
});
