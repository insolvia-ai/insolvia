import type { InsolviaApiClient, PortalCase } from '@insolvia-ai/api-client';

/**
 * One of the client's cases, from their list (`GET /v1/portal/cases`) —
 * `null` when it is not there: hidden by the firm, or not theirs. Every
 * portal screen under `/portal/cases/<caseId>` opens through this, so a case
 * the list does not offer is never fetched by id.
 */
export async function findPortalCase(
  client: InsolviaApiClient,
  caseId: string,
): Promise<PortalCase | null> {
  const cases = await client.listPortalCases();
  return cases.find((item) => item.id === caseId) ?? null;
}
