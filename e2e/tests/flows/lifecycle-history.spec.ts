import { expect, test } from '@playwright/test';

import { signIn } from '../../support/sign-in';

/**
 * A filed case's lifecycle history (#506, ADR 0027 row 2), read from the
 * seeded filed case.
 *
 * WHAT THIS PROVES THAT NOTHING ELSE CAN. The core and API suites prove the
 * one writer and `GET /v1/cases/<id>/lifecycle` against memory and a test
 * database; the admin suite proves the loader replays a fixture's
 * `lifecycle` into memory stores. Only this proves the chain on a seeded
 * environment: the loader wrote the `filed` event through the writer into
 * Postgres, the API reads it back, and the case page shows it — with the
 * petition chapter and the petition date the event carries.
 *
 * READ-ONLY. It opens a seeded fixture case (`seeds/fixtures/v6`,
 * `chapter-7-filed`) and changes nothing on it.
 *
 * SELECTOR CONTRACT with the app: the client list's search box and row link
 * (`support/scratch-case.ts`'s header), the case link named "Chapter 7 case
 * in …", and the activity line `lifecycle.tsx`'s `HistoryActivity` renders.
 */
const CLIENT = { given: 'Morgan', surname: 'Fixturely' } as const;

test.describe('the lifecycle history', () => {
  test('a seeded filed case shows its filed event with the petition chapter and date', async ({
    page,
  }) => {
    await signIn(page);

    await page.goto('/clients');
    await page.getByRole('textbox', { name: 'Search clients' }).fill(CLIENT.surname);
    await page
      .getByRole('link', { name: `${CLIENT.surname}, ${CLIENT.given}`, exact: true })
      .first()
      .click();
    await page
      .getByRole('link', { name: /^Chapter 7 case in / })
      .first()
      .click();

    await expect(
      page.getByText(/moved it from Ready to file to Filed under Chapter 7 · 2026-11-02/),
      "the case's `filed` event should carry the petition chapter and date — its absence " +
        'means the seed did not record it, or GET /v1/cases/<id>/lifecycle did not return it',
    ).toBeVisible({ timeout: 15_000 });
  });
});
