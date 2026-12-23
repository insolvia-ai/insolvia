import { type BrowserContext, type Page, test as base } from '@playwright/test';

import { authFile } from './env';

/**
 * `pageAs('staff')` — a page signed in as that seeded person, from the state
 * the `setup` project saved.
 *
 * NOT `test.use({ storageState })`, because the pool ROTATES refresh tokens:
 * every page load redeems the stored one and retires it, so a saved file is
 * good for one use. This writes the rotated state back when the test ends,
 * passed or failed. Safe because the suite runs one worker
 * (playwright.config.ts); two at once would redeem the same token.
 */
export const test = base.extend<{ pageAs: (handle: string) => Promise<Page> }>({
  pageAs: async ({ browser }, use) => {
    const contexts = new Map<string, BrowserContext>();
    await use(async (handle) => {
      const context =
        contexts.get(handle) ?? (await browser.newContext({ storageState: authFile(handle) }));
      contexts.set(handle, context);
      return context.newPage();
    });
    for (const [handle, context] of contexts) {
      await context.storageState({ path: authFile(handle) });
      await context.close();
    }
  },
});
