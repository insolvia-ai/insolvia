import { test as setup } from '@playwright/test';

import { authFile, firmHandles } from '../../support/env';
import { signIn } from '../../support/sign-in';

/**
 * Signs each seeded firm person in ONCE and saves their browser state, so a
 * `flows` spec about what a persona may do starts signed in as them
 * (Playwright's documented auth pattern: a `setup` project the test projects
 * depend on). The app keeps its refresh token in localStorage, which is what
 * `storageState` carries; it never holds the password.
 *
 * `auth-round-trip.spec.ts` still signs in for real: the sign-in is its subject.
 */
for (const handle of firmHandles()) {
  setup(`sign in as ${handle}`, async ({ page }) => {
    await signIn(page, handle);
    await page.context().storageState({ path: authFile(handle) });
  });
}
