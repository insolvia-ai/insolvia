import { expect, type Page } from '@playwright/test';

import { firmHandles } from '../../support/env';
import { test } from '../../support/personas';

/**
 * What each seeded firm persona is shown and refused (seeds/README.md,
 * "Personas"). Each starts signed in from the `setup` project's saved state
 * (`support/personas.ts`).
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
  // Home's own heading first: "Loading your firm" draws a shell of its own,
  // whose rail is replaced when the real screen arrives.
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  const rail = page.getByRole('navigation', { name: 'Primary' });
  for (const entry of RAIL) {
    await expect(
      rail.getByRole('link', { name: entry, exact: true }),
      `the rail should ${shown.includes(entry) ? 'show' : 'not show'} ${entry}`,
    ).toHaveCount(shown.includes(entry) ? 1 : 0);
  }
}

/** The path of a case `admin` (a page signed in as the admin) lists, skipping links that match `excluding`. */
async function adminCasePath(admin: Page, excluding?: RegExp): Promise<string> {
  await admin.goto('/cases');
  await expect(caseLinks(admin).first()).toBeVisible();
  for (const link of await caseLinks(admin).all()) {
    if (excluding?.test((await link.getAttribute('aria-label')) ?? '')) continue;
    await link.click();
    await admin.waitForURL(/\/cases\/(?!new)[^/]+$/);
    return new URL(admin.url()).pathname;
  }
  throw new Error('the admin sees no case to probe with');
}

async function expectUnavailable(page: Page, path: string) {
  await page.goto(path);
  await expect(
    page.getByRole('heading', { name: 'Case unavailable' }),
    'a case the caller may not see should read as unavailable (the API answered 404)',
  ).toBeVisible();
}

test.describe('admin', () => {
  test('sees every rail entry, Firm included', async ({ pageAs }) => {
    const page = await pageAs('admin');
    await expectRail(page, RAIL);
    await page.goto('/cases');
    await expect(page.getByRole('button', { name: 'New case' })).toBeVisible();
  });
});

test.describe('paralegal', () => {
  test.skip(!firmHandles().includes('paralegal'), "no paralegal in this target's seed");

  test('works cases but does not administer the firm', async ({ pageAs }) => {
    const page = await pageAs('paralegal');
    await expectRail(page, ['Home', 'Clients', 'Cases', 'Calendar']);
  });

  test('lists only the case it opened, and a colleague’s is unavailable', async ({ pageAs }) => {
    const page = await pageAs('paralegal');
    await page.goto('/cases');
    await expect(caseLinks(page)).toHaveCount(1);
    await expect(caseLinks(page).first()).toHaveAccessibleName(/Paralegal$/);

    await expectUnavailable(page, await adminCasePath(await pageAs('admin'), /Paralegal$/));
  });
});

test.describe('staff', () => {
  test.skip(!firmHandles().includes('staff'), "no staff member in this target's seed");

  test('sees clients, cases and the calendar, not the firm', async ({ pageAs }) => {
    const page = await pageAs('staff');
    await expectRail(page, ['Home', 'Clients', 'Cases', 'Calendar']);
  });

  test('may read cases but is offered no way to open one', async ({ pageAs }) => {
    const page = await pageAs('staff');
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

  test('administers its own firm', async ({ pageAs }) => {
    const page = await pageAs('outsider');
    await expectRail(page, RAIL);
  });

  test('gets not-found on the dev firm’s case', async ({ pageAs }) => {
    const page = await pageAs('outsider');
    await expectUnavailable(page, await adminCasePath(await pageAs('admin')));
  });
});
