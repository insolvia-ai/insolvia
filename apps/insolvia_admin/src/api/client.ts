/**
 * A small typed client for the admin service's six routes.
 *
 * Every type comes from the admin service's spec (`services/admin/openapi.json`,
 * ADR 0031) through the valibot schemas `scripts/generate.ts` writes to
 * `generated/`, and every response is checked against its schema at runtime:
 * a shape the spec does not allow is an `AdminApiError`, never a cast.
 *
 * The token arrives through a PROVIDER read per request (the same seam the
 * app's client uses), and a 401 raises `AdminUnauthorizedError` so the
 * caller can route to sign-in — there is no refresh to attempt (#209:
 * memory-only tokens; expiry means re-authenticate).
 */
import * as v from 'valibot';

import {
  vFirm,
  vFirmProvision,
  vFirms,
  vFirmSummary,
  vFirmUser,
  vFirmUsers,
  vProvisioned,
} from './generated/valibot.gen';

export type Firm = v.InferOutput<typeof vFirm>;
export type FirmSummary = v.InferOutput<typeof vFirmSummary>;
export type FirmUser = v.InferOutput<typeof vFirmUser>;
export type Provisioned = v.InferOutput<typeof vProvisioned>;
export type FirmStatus = Firm['status'];

/** What the portal sends: stricter than the spec's body, whose fields are all
 * optional because the service's parser, not the model, owns the rules. */
export interface ProvisionRequest {
  readonly name: string;
  readonly admin: {
    readonly email: string;
    readonly firstName: string;
    readonly lastName: string;
  };
}
// Fails to compile if the spec's body stops accepting what the portal sends.
const provisionRequestFitsTheSpec = (r: ProvisionRequest): v.InferInput<typeof vFirmProvision> => r;
void provisionRequestFitsTheSpec;

export class AdminApiError extends Error {
  readonly statusCode: number;
  /** Per-field messages when the service answered a field-validation 400. */
  readonly fields: Readonly<Record<string, string>> | null;

  constructor(statusCode: number, message: string, fields: Record<string, string> | null = null) {
    super(message);
    this.name = 'AdminApiError';
    this.statusCode = statusCode;
    this.fields = fields;
  }
}

export class AdminUnauthorizedError extends AdminApiError {
  constructor() {
    super(401, 'authentication required');
    this.name = 'AdminUnauthorizedError';
  }
}

export type TokenProvider = () => string | null;

export class AdminClient {
  private readonly baseUrl: string;
  private readonly token: TokenProvider;

  // Explicit fields, not parameter properties: the root tsconfig's
  // erasableSyntaxOnly rejects the shorthand.
  constructor(baseUrl: string, token: TokenProvider) {
    this.baseUrl = baseUrl;
    this.token = token;
  }

  private async send(method: string, path: string, body?: unknown): Promise<unknown> {
    const token = this.token();
    if (token === null) {
      throw new AdminUnauthorizedError();
    }
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      // Assigned conditionally rather than `undefined`-valued: the root
      // tsconfig's exactOptionalPropertyTypes treats those differently.
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
    const response = await fetch(`${this.baseUrl}${path}`, init);

    if (response.status === 401) {
      throw new AdminUnauthorizedError();
    }
    if (response.status === 204) {
      return undefined;
    }
    const payload = (await response.json().catch(() => null)) as {
      message?: unknown;
      fields?: unknown;
    } | null;
    if (!response.ok) {
      const fields =
        payload !== null && typeof payload.fields === 'object'
          ? (payload.fields as Record<string, string>)
          : null;
      const message =
        payload !== null && typeof payload.message === 'string'
          ? payload.message
          : `request failed (${response.status})`;
      throw new AdminApiError(response.status, message, fields);
    }
    return payload;
  }

  private async request<S extends v.GenericSchema>(
    schema: S,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<v.InferOutput<S>> {
    const result = v.safeParse(schema, await this.send(method, path, body));
    if (!result.success) {
      // The path, never the value: a value may be a person's name or email.
      const where = v.getDotPath(result.issues[0]) ?? '(body)';
      throw new AdminApiError(502, `response did not match the admin API spec at "${where}"`);
    }
    return result.output;
  }

  async listFirms(): Promise<readonly FirmSummary[]> {
    return (await this.request(vFirms, 'GET', '/v1/firms')).firms;
  }

  async getFirm(firmId: string): Promise<FirmSummary> {
    return this.request(vFirmSummary, 'GET', `/v1/firms/${firmId}`);
  }

  async provisionFirm(request: ProvisionRequest): Promise<Provisioned> {
    return this.request(vProvisioned, 'POST', '/v1/firms', request);
  }

  async setFirmStatus(firmId: string, status: FirmStatus): Promise<Firm> {
    return this.request(vFirm, 'PATCH', `/v1/firms/${firmId}`, { status });
  }

  async listFirmUsers(firmId: string): Promise<readonly FirmUser[]> {
    return (await this.request(vFirmUsers, 'GET', `/v1/firms/${firmId}/users`)).users;
  }

  async resendInvite(firmId: string, subject: string): Promise<void> {
    await this.send('POST', `/v1/firms/${firmId}/users/${subject}/resend-invite`);
  }
}
