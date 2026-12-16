import type { InsolviaApiClient, PortalCase } from '@insolvia-ai/api-client';

/**
 * The case the portal opens (#501): every portal call is scoped to one of the
 * client's cases (`GET /v1/portal/cases`). `null` when the firm has hidden
 * every case, or there is none — the same "no case linked" answer as a 403.
 */
// shortcut: the portal opens the client's first visible case; #502 replaces it with the case picker.
export async function firstPortalCase(client: InsolviaApiClient): Promise<PortalCase | null> {
  const [first] = await client.listPortalCases();
  return first ?? null;
}
