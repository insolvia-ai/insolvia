import type {
  ApiException,
  Case,
  PortalClientStatus,
  ProspectStage,
} from '@insolvia-ai/api-client';
import type { BadgeIntent } from '@insolvia-ai/design-system';

/**
 * How a case's own status reads, rather than the wire's snake_case, and the
 * badge it wears — THE one mapping, shared by the case list, a client's
 * record, the case's own header, the dashboard's recent cases and the
 * overview's lifecycle panel, which show the same cases and should not
 * disagree about what "ready_to_file" is called. Exhaustive over the
 * lifecycle (issue #355), so a status added there cannot ship unnamed.
 */
export const CASE_STATUS_LABEL: Readonly<Record<Case['status'], string>> = {
  intake: 'In intake',
  ready_to_file: 'Ready to file',
  filed: 'Filed',
  discharged: 'Discharged',
  dismissed: 'Dismissed',
  closed: 'Closed',
};

export const CASE_STATUS_INTENT: Readonly<Record<Case['status'], BadgeIntent>> = {
  intake: 'neutral',
  ready_to_file: 'success',
  filed: 'primary',
  discharged: 'success',
  dismissed: 'danger',
  closed: 'neutral',
};

/**
 * Where a prospect CLIENT sits in the funnel, as a person says it (#355 —
 * the funnel is the client's; a case starts retained).
 */
export const PROSPECT_STAGE_LABEL: Readonly<Record<ProspectStage, string>> = {
  possible: 'Possible',
  consultation_scheduled: 'Consultation scheduled',
  awaiting_signed_agreement: 'Awaiting signed agreement',
  exhausted: 'Exhausted',
};

/**
 * A client's portal login as staff read it (#502) — shared by the client's
 * record and the case's portal panel. `null` is "never invited".
 */
export const PORTAL_STATUS_LABEL: Readonly<Record<PortalClientStatus | 'none', string>> = {
  none: 'Not invited',
  invited: 'Invited',
  active: 'Active',
  revoked: 'Revoked',
};

export const PORTAL_STATUS_INTENT: Readonly<Record<PortalClientStatus | 'none', BadgeIntent>> = {
  none: 'neutral',
  invited: 'warning',
  active: 'success',
  revoked: 'neutral',
};

/** The server's message without the error-class prefix the api-client adds. */
export function serverMessage(cause: ApiException, fallback: string): string {
  return cause.message.replace(/^[A-Za-z]+Error:\s*/, '') || fallback;
}
