import { type Browser, expect, type Page, test } from '@playwright/test';

import { authFile, firmHandles } from '../../support/env';

/**
 * What each seeded firm persona is shown and refused (seeds/README.md,
 * "Personas"). Each starts signed in from the `setup` project's saved state.
 *
 * The rules are the API's and are pinned there (unit tier; the integration
 * tier's test_roles.py proves the wiring). This proves the UI follows them:
 * the rail shows the entries each grant permits (`app-shell.tsx`), a
 * view-only role is offered no way to open a case, and a case the caller may
 * not see reads as unavailable — the same screen whether it belongs to a
 * colleague or another firm, so the UI is no probe for which ids exist.
 *
 * READ-ONLY: nothing here writes, so no scratch case is needed.
 *
 * SELECTOR CONTRACT with `apps/insolvia_app`: navigation "Primary" with links
 * Home / Clients / Cases / Calendar / Firm; on `/cases` a button "New case"
 * and a link per case "Chapter N case in <district>, opened <date> by
 * <name>"; `/cases/new`'s refusal text; the case shell's "Case unavailable".
 */

const RAIL = ['Home', 'Clients', 'Cases', 'Calendar', 'Firm'] as const;
const caseLinks = (page: Page) => page.getByRole('link', { name: /^Chapter \d+ case in / });

async function expectRail(page: Page, shown: readonly (typeof RAIL)[number][]) {
  await page.goto('/');
  const rail = page.getByRole('navigation', { name: 'Primary' });
  await expect(rail.getByRole('link', { name: 'Home', exact: true })).toBeVisible();
  for (const entry of RAIL) {
    await expect(
      rail.getByRole('link', { name: entry, exact: true }),
      `the rail should ${shown.includes(entry) ? 'show' : 'not show'} ${entry}`,
    ).toHaveCount(shown.includes(entry) ? 1 : 0);
  }
}

/** The URL of a Dev Firm case the admin sees and `excluding` did not open. */
async function adminCaseUrl(browser: Browser, excluding?: RegExp): Promise<string> {
  const context = await browser.newContext({ storageState: authFile('admin') });
  try {
    const page = await context.newPage();
    await page.goto('/cases');
    await expect(caseLinks(page).first()).toBeVisible();
    const links = await caseLinks(page).all();
    for (const link of links) {
      const name = (await link.getAttribute('aria-label')) ?? '';
      if (excluding?.test(name)) continue;
      await link.click();
      await page.waitForURL(/\/cases\/(?!new)[^/]+$/);
      return new URL(page.url()).pathname;
    }
    throw new Error('the admin sees no case to probe with');
  } finally {
    await context.close();
  }
}

async function expectUnavailable(page: Page, path: string) {
  await page.goto(path);
  await expect(
    page.getByRole('heading', { name: 'Case unavailable' }),
    'a case the caller may not see should read as unavailable (the API answered 404)',
  ).toBeVisible();
}

test.describe('admin', () => {
  test.use({ storageState: authFile('admin') });

  test('sees every rail entry, Firm included', async ({ page }) => {
    await expectRail(page, RAIL);
    await page.goto('/cases');
    await expect(page.getByRole('button', { name: 'New case' })).toBeVisible();
  });
});

test.describe('paralegal', () => {
  test.skip(!firmHandles().includes('paralegal'), "no paralegal in this target's seed");
  test.use({ storageState: authFile('paralegal') });

  test('works cases but does not administer the firm', async ({ page }) => {
    await expectRail(page, ['Home', 'Clients', 'Cases', 'Calendar']);
  });

  test('lists only the case it opened, and a colleague’s is unavailable', async ({
    page,
    browser,
  }) => {
    await page.goto('/cases');
    await expect(caseLinks(page)).toHaveCount(1);
    await expect(caseLinks(page).first()).toHaveAccessibleName(/Paralegal$/);

    await expectUnavailable(page, await adminCaseUrl(browser, /Paralegal$/));
  });
});

test.describe('staff', () => {
  test.skip(!firmHandles().includes('staff'), "no staff member in this target's seed");
  test.use({ storageState: authFile('staff') });

  test('sees clients, cases and the calendar, not the firm', async ({ page }) => {
    await expectRail(page, ['Home', 'Clients', 'Cases', 'Calendar']);
  });

  test('may read cases but is offered no way to open one', async ({ page }) => {
    await page.goto('/cases');
    await expect(caseLinks(page).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'New case' })).toHaveCount(0);

    await page.goto('/cases/new');
    await expect(
      page.getByText('Your firm has not given you permission to open cases.'),
    ).toBeVisible();
  });
});

test.describe('outsider', () => {
  test.skip(!firmHandles().includes('outsider'), "no second firm in this target's seed");
  test.use({ storageState: authFile('outsider') });

  test('administers its own firm', async ({ page }) => {
    await expectRail(page, RAIL);
  });

  test('gets not-found on the dev firm’s case', async ({ page, browser }) => {
    await expectUnavailable(page, await adminCaseUrl(browser));
  });
});
