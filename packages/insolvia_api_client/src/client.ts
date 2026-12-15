import {
  ApiException,
  ApiReauthenticationRequiredException,
  ApiUnauthorizedException,
  ApiValidationException,
} from './exceptions.ts';
import {
  CASE_STATUSES,
  DOCUMENT_STATUSES,
  COUNSELING_EXEMPTIONS,
  COUNSELING_STATUSES,
  FILING_ROLES,
  PROVENANCE_SOURCES,
  TAX_ID_KINDS,
  VENUE_BASES,
  INCOME_COLUMNS,
  MARITAL_FILING_STATUSES,
  MEANS_TEST_FORMS,
  MEANS_TEST_OUTCOMES,
  PLAN_CLASSES,
  PRESUMPTION_EXEMPTIONS,
  PROSPECT_STAGES,
  PORTAL_INPUT_TYPES,
  QUESTIONNAIRE_SECTION_IDS,
  SIGNATURE_PAGES_MODES,
  addFirmUserRequestToJson,
  calendarEventDraftToJson,
  calendarWindowQuery,
  caseEntityRequestToJson,
  createCaseRequestToJson,
  createDocumentRequestToJson,
  createTaskRequestToJson,
  firmClientDraftToJson,
  formPreviewQuery,
  libraryCreditorDraftToJson,
  listCasesQuery,
  listMyTasksQuery,
  noteRequestToJson,
  outputOptionsRequestToJson,
  putDebtorRequestToJson,
  updateCaseChangesToJson,
  updateFirmRequestToJson,
  updateFirmUserRequestToJson,
  updateMeRequestToJson,
  updateTaskRequestToJson,
  waitlistSubmissionToJson,
} from './models.ts';
import type {
  AddFirmUserRequest,
  Address,
  AssetExemptionClaim,
  AssetExemptionFigures,
  AssetLiens,
  CandidateOrigin,
  CandidateStatus,
  Case,
  CaseAssignee,
  CaseChapter,
  CaseCollection,
  CaseEntity,
  ClientRole,
  InvitePortalClientRequest,
  PortalClient,
  PortalClientStatus,
  PortalMe,
  FirmQuestionnaire,
  FirmQuestionnaireSection,
  PortalQuestionnaire,
  PortalQuestionnaireSection,
  PortalQuestion,
  PortalAnswer,
  PortalAnswerValue,
  CreatePortalAnswerRequest,
  CandidateQuestion,
  QuestionnaireSectionId,
  SaveFirmQuestionnaireRequest,
  ProspectStage,
  CaseEntityRequest,
  CaseForm,
  FilingChecklistItem,
  FilingDocument,
  FilingApproval,
  FilingApprovalBasis,
  FilingApprovalDocument,
  FilingApprovalView,
  FilingConfirmation,
  FilingHandBack,
  FilingRecord,
  FilingResolution,
  FilingResolutionRequest,
  FilingSet,
  FilingSetBasis,
  FilingSetCheck,
  CaseLiens,
  CaseMeansTest,
  CaseProblem,
  CaseStandards,
  CaseStatus,
  CaseStatusChange,
  CaseSummary,
  CaseTotals,
  ClaimLien,
  ExemptionAnalysis,
  ExemptionElection,
  ExemptionElectionOption,
  ExemptionEntryAvailability,
  ExemptionLookbacks,
  ExemptionSet,
  StatutoryLimitFigure,
  CmiColumn,
  CmiEntry,
  CmiGap,
  CmiLine,
  CmiTrace,
  HouseholdFigure,
  MeansTestChapter13,
  MeansTestLine,
  MedianComparison,
  LiquidationAsset,
  PlanCalculation,
  PlanClass,
  PlanPayoutRow,
  PlanPoolClaim,
  PlanScenario,
  PlanScenarioRequest,
  SourcedAmount,
  PresumptionExemption,
  CreateCaseRequest,
  CreateDocumentRequest,
  CreateDocumentResult,
  CreditCounseling,
  CreditorMatrix,
  CreditorMatrixProblem,
  Debtor,
  Document,
  DocumentDownload,
  DocumentStatus,
  DocumentUpload,
  CourtDistrict,
  CourtDivision,
  CourtRegistry,
  ExtractionCandidate,
  FilingRole,
  Firm,
  FirmColleague,
  FirmFeature,
  FirmClient,
  FirmClientCase,
  FirmClientDraft,
  FirmClientMerge,
  FirmClientStatus,
  FirmMembership,
  FirmRole,
  FirmStatus,
  FirmUser,
  FirmUserStatus,
  FormMetric,
  FormPreview,
  FormPreviewOptions,
  HealthStatus,
  Job,
  JobFailure,
  JobKind,
  JobStatus,
  LibraryCreditor,
  LibraryCreditorDraft,
  FilingCredential,
  FilingCredentialEnrolment,
  FilingAuthorizationStatus,
  FilingAuthorizationText,
  CalendarEvent,
  CalendarEventDraft,
  CalendarFeedToken,
  CalendarWindow,
  CalendarWindowOptions,
  ListCasesOptions,
  ListCasesResult,
  ListMyTasksOptions,
  LocalStandardsFigures,
  NationalStandardsFigures,
  Note,
  NoteRequest,
  NoticeParty,
  OtherName,
  OutputOptions,
  OutputOptionsRequest,
  Packet,
  PacketDownload,
  PermissionLevel,
  Letterhead,
  PersonName,
  Principal,
  ProvenanceEntry,
  ProvenanceMap,
  PutDebtorRequest,
  ReviewCandidateRequest,
  ReviewedCandidate,
  TaxIdView,
  Task,
  CreateTaskRequest,
  SignatureBlock,
  UpdateCaseChanges,
  UpdateFirmRequest,
  UpdateFirmUserRequest,
  UpdateMeRequest,
  UpdateTaskRequest,
  UploadDocumentOptions,
  Venue,
  WaitlistConfirmation,
  WaitlistSubmission,
} from './models.ts';
// Document request checklists (ADR 0023 PR 5) — their own import, so the
// section reads as one unit.
import { DOCUMENT_CHANNELS, DOCUMENT_REQUEST_STATUSES, newChecklistItemToJson } from './models.ts';
import type {
  ApplyChecklistResult,
  CaseDocumentRequests,
  ChecklistItem,
  CreatePortalDocumentRequest,
  CreatePortalDocumentResult,
  DocumentRequest,
  DocumentRequestProgress,
  FirmDocumentChecklist,
  NewChecklistItem,
  PortalDocumentRequest,
  PortalDocumentRequests,
  PortalUpload,
  SaveDocumentChecklistRequest,
  UploadPortalDocumentOptions,
} from './models.ts';

/**
 * The subset of the platform `fetch` this client uses. Injectable so tests
 * can stub the transport without a server, and so a host that polyfills
 * `fetch` can hand its own in.
 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Supplies the Cognito **access token** for protected calls, or `undefined`
 * when there is no signed-in user.
 *
 * This client deliberately does not own token storage, refresh, or expiry:
 * that is the host app's job (secure storage on native, the auth session on
 * web), and baking it in here would make this package depend on one of them.
 * The seam is a single callback, consulted once per protected request so a
 * token refreshed between calls is picked up without rebuilding the client.
 *
 * Both shapes work — a synchronous read from an in-memory store, or an async
 * read from secure storage — because the client `await`s the result either
 * way.
 */
export type AccessTokenProvider = () => string | undefined | Promise<string | undefined>;

/** Options accepted by the {@link InsolviaApiClient} constructor. */
export interface InsolviaApiClientOptions {
  /**
   * Transport override. Defaults to the platform `fetch`, looked up at call
   * time so a client constructed before a polyfill lands still works.
   */
  readonly fetch?: FetchLike | undefined;
  /**
   * Supplies the bearer token for protected calls. Omit it for a client that
   * only makes public calls (`health`, `joinWaitlist`) — those never send an
   * `Authorization` header, with or without a provider configured.
   */
  readonly accessToken?: AccessTokenProvider | undefined;
}

const JSON_HEADERS = {
  Accept: 'application/json',
  'Content-Type': 'application/json',
} as const;

const ACCEPT_JSON_HEADERS = { Accept: 'application/json' } as const;

/**
 * A typed client for the Insolvia API.
 *
 * ```ts
 * const client = new InsolviaApiClient('https://staging-api.insolvia.ai');
 * const status = await client.health();
 * ```
 *
 * Error model:
 * - 401, or a protected call with no token to send →
 *   {@link ApiUnauthorizedException};
 * - 400 with per-field messages → {@link ApiValidationException};
 * - any other unexpected status, or an undecodable success body →
 *   {@link ApiException};
 * - transport failures (DNS, refused connection, …) propagate untouched as
 *   whatever `fetch` rejects with.
 *
 * Public vs protected: `health` and `joinWaitlist` are public and never send
 * an `Authorization` header, even when {@link InsolviaApiClientOptions.accessToken}
 * is configured. `me` is protected and always sends one.
 *
 * There is no `close()`: `fetch` owns no client object the caller has to
 * release.
 */
export class InsolviaApiClient {
  readonly #baseUrl: string;
  readonly #fetch: FetchLike;
  readonly #accessToken: AccessTokenProvider | undefined;

  /**
   * `baseUrl` is the API origin, with or without a trailing slash — e.g.
   * `http://localhost:8080` or `https://api.insolvia.ai`.
   */
  constructor(baseUrl: string, options: InsolviaApiClientOptions = {}) {
    this.#baseUrl = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
    // Wrapped rather than `globalThis.fetch.bind(...)`: the lookup stays
    // late, and the call keeps `globalThis` as its receiver (browsers throw
    // "Illegal invocation" on a detached `fetch`).
    this.#fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.#accessToken = options.accessToken;
  }

  /**
   * Builds the headers for a protected call: `Accept: application/json` plus
   * `Authorization: Bearer <token>`.
   *
   * Throws {@link ApiUnauthorizedException} — **before touching the network**
   * — when no provider is configured or it yields nothing. A request that is
   * certain to be rejected is not worth a round trip, and the app gets the
   * same exception type it would get from a server 401, so one `catch` covers
   * both.
   *
   * `await` covers a sync and an async provider identically.
   */
  async #protectedHeaders(): Promise<Record<string, string>> {
    const token = await this.#accessToken?.();
    if (token === undefined || token.trim() === '') {
      // The token is absent here by definition, so there is nothing to leak;
      // note that no branch of this class ever puts a token in a message.
      throw new ApiUnauthorizedException({ statusCode: 401, body: '', source: 'client' });
    }
    return { ...ACCEPT_JSON_HEADERS, Authorization: `Bearer ${token}` };
  }

  /** `GET /health` — the API's liveness/identity endpoint. */
  async health(): Promise<HealthStatus> {
    const response = await this.#fetch(`${this.#baseUrl}/health`, {
      method: 'GET',
      headers: ACCEPT_JSON_HEADERS,
    });
    const decoded = await decodeExpected(response, 200);
    return {
      status: requireString(decoded, 'status'),
      service: requireString(decoded, 'service'),
      version: requireString(decoded, 'version'),
      environment: requireString(decoded, 'environment'),
    };
  }

  /**
   * `POST /v1/waitlist` — submit a waitlist entry.
   *
   * Returns the server's confirmation on 201. Throws
   * {@link ApiValidationException} on a 400 with per-field messages.
   */
  async joinWaitlist(submission: WaitlistSubmission): Promise<WaitlistConfirmation> {
    const response = await this.#fetch(`${this.#baseUrl}/v1/waitlist`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(waitlistSubmissionToJson(submission)),
    });
    const decoded = await decodeExpected(response, 201);
    return {
      id: requireString(decoded, 'id'),
      submittedAt: requireString(decoded, 'submittedAt'),
    };
  }

  /**
   * `GET /v1/me` — the signed-in caller's identity, and the app's "is my
   * access token still good?" probe.
   *
   * Protected: sends `Authorization: Bearer <token>` from the configured
   * {@link InsolviaApiClientOptions.accessToken} provider. Throws
   * {@link ApiUnauthorizedException} when the API answers 401, and — without
   * making a request at all — when there is no token to send.
   *
   * Note the path is `/v1/me`, not `/me`: it is versioned like
   * `/v1/waitlist`, and unlike the unversioned `/health`.
   */
  async me(): Promise<Principal> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/me`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    // `firm` is absent — not null — for a caller nobody has added to a firm
    // yet. That is a state, not a failure: every other authenticated endpoint
    // answers 403 for them, and this is the one that says so as an answer, so
    // a client can render "ask your administrator" instead of an error screen.
    const firm = optionalFirmMembership(decoded);
    return {
      subject: requireString(decoded, 'subject'),
      username: requireNullableString(decoded, 'username'),
      clientId: requireString(decoded, 'clientId'),
      scopes: requireStringArray(decoded, 'scopes'),
      expiresAt: requireNullableNumber(decoded, 'expiresAt'),
      ...(firm === undefined ? {} : { firm }),
    };
  }

  /**
   * `PATCH /v1/me` — correct your own name.
   *
   * Your name only; see {@link UpdateMeRequest} for why nothing else is
   * self-service, and why either half alone is a legitimate body. Any ACTIVE
   * firm member may call it — no permission level is required, which is the
   * point of the endpoint. Answers with the same body as {@link me}, so the
   * caller re-renders from the response instead of following up with a GET —
   * which is also how a client holding a cached `/v1/me` refreshes it after a
   * rename. Throws {@link ApiValidationException} on a 400 with a per-field
   * message (`firstName` / `lastName`), and a plain {@link ApiException} with
   * `statusCode` 403 for a caller in no firm — unlike the GET, which reports
   * that state as an answer, there is no row to rename.
   */
  async updateMe(request: UpdateMeRequest): Promise<Principal> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/me`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(updateMeRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 200);
    const firm = optionalFirmMembership(decoded);
    return {
      subject: requireString(decoded, 'subject'),
      username: requireNullableString(decoded, 'username'),
      clientId: requireString(decoded, 'clientId'),
      scopes: requireStringArray(decoded, 'scopes'),
      expiresAt: requireNullableNumber(decoded, 'expiresAt'),
      ...(firm === undefined ? {} : { firm }),
    };
  }

  /**
   * `POST /v1/cases` — start a new case.
   *
   * Protected: same bearer-token mechanism as {@link me}. Returns the created
   * {@link Case} on 201. Throws {@link ApiValidationException} on a 400 with
   * per-field messages (e.g. an out-of-range chapter).
   */
  async createCase(request: CreateCaseRequest): Promise<Case> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/cases`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(createCaseRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 201);
    return caseFromJson(decoded);
  }

  /**
   * `GET /v1/cases` — the signed-in caller's cases, paginated.
   *
   * `limit` and `cursor` are both optional and, per this package's rule,
   * omitted from the query string entirely when absent — see
   * {@link listCasesQuery}. `nextCursor` on the result is absent, not `null`,
   * on the last page.
   */
  async listCases(options: ListCasesOptions = {}): Promise<ListCasesResult> {
    const headers = await this.#protectedHeaders();
    const query = listCasesQuery(options).toString();
    const url = `${this.#baseUrl}/v1/cases${query === '' ? '' : `?${query}`}`;
    const response = await this.#fetch(url, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    const cases = requireCaseArray(decoded, 'cases');
    const nextCursor = optionalString(decoded, 'nextCursor');
    // Built conditionally, not `{ cases, nextCursor }`: a present key with
    // value `undefined` still shows up in `'nextCursor' in result`, and the
    // contract requires the key to be genuinely absent on the last page.
    return nextCursor === undefined ? { cases } : { cases, nextCursor };
  }

  /**
   * `GET /v1/cases/{caseId}` — a single case by id.
   *
   * Throws a plain {@link ApiException} (statusCode `404`) when `caseId` is
   * unknown **or** belongs to a different caller — the API deliberately
   * answers both the same way, so a 404 here must never be rendered as "this
   * case does not exist" in the UI.
   */
  async getCase(caseId: string): Promise<Case> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return caseFromJson(decoded);
  }

  /**
   * `PATCH /v1/cases/{caseId}` — change a subset of a case's fields.
   *
   * `changes` may hold any subset of {@link UpdateCaseChanges}; omitted
   * keys mean "leave unchanged" and are never sent — see
   * {@link updateCaseChangesToJson}. Returns the updated {@link Case} on 200.
   *
   * Like {@link getCase}, a 404 means unknown *or* not-owned; see that method's
   * note.
   */
  async updateCase(caseId: string, changes: UpdateCaseChanges): Promise<Case> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(updateCaseChangesToJson(changes)),
    });
    const decoded = await decodeExpected(response, 200);
    return caseFromJson(decoded);
  }

  /**
   * `POST /v1/cases/{caseId}/jobs` — hand minutes-long work to the async
   * pipeline (ADR 0018). Body is `{"kind"}` and nothing else: workers read
   * everything from the case, so there is no payload to send.
   *
   * Always 202 with the {@link Job} now in flight — which is a FRESH job, or
   * the already-active one of the same kind: one active job per (case, kind)
   * is the server's idempotency rule, so re-calling this after a timeout is
   * safe and never starts a duplicate run. Poll {@link getCaseJob} until the
   * status settles.
   *
   * `outputOptions` (issue 13.11) is the `packet_assembly` kind's own field —
   * a "Draft" watermark, the top-margin date/time, signature-page selection,
   * `/s/` electronic signatures, and a chosen subset of forms. Omitted
   * entirely means the plain filing set, exactly as every packet before this
   * option existed; every other kind refuses it, the `documentId` rule's own
   * shape.
   *
   * Throws {@link ApiValidationException} on a 400 (message keyed `kind`,
   * `documentId`, or an `outputOptions` field such as `signaturePages` or an
   * unfiled `forms` entry); a plain {@link ApiException} with 404 when the
   * case is unknown *or* not the caller's (see {@link getCase}), and with 503
   * in the brief deploy window where this environment's pipeline is not up
   * yet — retry later.
   */
  async acceptCaseJob(
    caseId: string,
    kind: JobKind,
    options?: { readonly documentId?: string; readonly outputOptions?: OutputOptionsRequest },
  ): Promise<Job> {
    const headers = await this.#protectedHeaders();
    const documentId = options?.documentId;
    const outputOptions = options?.outputOptions;
    const response = await this.#fetch(this.#jobsUrl(caseId), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      // `documentId` exactly when given (the document-scoped kinds require
      // it, every other kind refuses it); `options` exactly when given (only
      // `packet_assembly` accepts it) — never a client-shaped payload
      // otherwise, the same "identifiers/options only" rule the server pins.
      body: JSON.stringify({
        kind,
        ...(documentId === undefined ? {} : { documentId }),
        ...(outputOptions === undefined
          ? {}
          : { options: outputOptionsRequestToJson(outputOptions) }),
      }),
    });
    const decoded = await decodeExpected(response, 202);
    return jobFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/jobs/{jobId}` — one job's status.
   *
   * Like {@link getCase}, a 404 means the case is unknown *or* not the
   * caller's — and also covers a job id from another case, which does not
   * resolve here by construction.
   */
  async getCaseJob(caseId: string, jobId: string): Promise<Job> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#jobsUrl(caseId)}/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return jobFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/extraction/candidates` — the case's review
   * queue (issue 8.9): machine-proposed records awaiting, or past, human
   * confirmation. Both streams — document extraction and MCP agent
   * proposals — distinguishable only by each row's `origin`.
   *
   * Gated on the `extraction_review` feature: `hidden` answers 403 (check
   * `me.permissions` before routing here), `view_only` and up may read.
   * `status` narrows server-side; the review screen reads `'pending'`.
   */
  async listExtractionCandidates(
    caseId: string,
    status?: CandidateStatus,
  ): Promise<readonly ExtractionCandidate[]> {
    const headers = await this.#protectedHeaders();
    const query = status === undefined ? '' : `?status=${encodeURIComponent(status)}`;
    const response = await this.#fetch(`${this.#extractionCandidatesUrl(caseId)}${query}`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireCandidateArray(decoded, 'candidates');
  }

  /**
   * `POST /v1/cases/{caseId}/extraction/candidates/{candidateId}/review` —
   * the one confirmation act (issue 8.9): accept a pending candidate into
   * the case (optionally with the record as the human corrected it), or
   * reject it. Requires `extraction_review: add_edit`; `view_only` gets a
   * 403 here while the listing above still answers.
   *
   * Throws {@link ApiValidationException} on a 400 — including the
   * "confirm the referenced creditor/employment candidate first" refusal,
   * keyed by the reference field — and a plain {@link ApiException} with
   * 409 when the candidate was already reviewed (by this reviewer's own
   * earlier call, or by a colleague who won the race).
   */
  async reviewExtractionCandidate(
    caseId: string,
    candidateId: string,
    review: ReviewCandidateRequest,
  ): Promise<ReviewedCandidate> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#extractionCandidatesUrl(caseId)}/${encodeURIComponent(candidateId)}/review`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          review.correctedPayload === undefined
            ? { action: review.action }
            : { action: review.action, correctedPayload: review.correctedPayload },
        ),
      },
    );
    const decoded = await decodeExpected(response, 200);
    const candidate = candidateFromJson(childObject(decoded, 'candidate'));
    if (decoded.json.record === undefined) {
      return { candidate };
    }
    return { candidate, record: childObject(decoded, 'record').json };
  }

  /** `/v1/cases/{caseId}/extraction/candidates`, with the id encoded once. */
  #extractionCandidatesUrl(caseId: string): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/extraction/candidates`;
  }

  /** `/v1/cases/{caseId}/jobs`, with the id encoded exactly once. */
  #jobsUrl(caseId: string): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/jobs`;
  }

  /** `/v1/cases/{caseId}/documents`, with the id encoded exactly once. */
  #documentsUrl(caseId: string): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/documents`;
  }

  /** `/v1/cases/{caseId}/documents/{documentId}`. */
  #documentUrl(caseId: string, documentId: string): string {
    return `${this.#documentsUrl(caseId)}/${encodeURIComponent(documentId)}`;
  }

  /**
   * `POST /v1/cases/{caseId}/documents` — record a document and mint a
   * capability to upload its bytes.
   *
   * **This is step one of three, and the record it creates is not a document
   * yet.** It comes back `status: 'pending'`, and a pending record whose
   * {@link completeDocument} never runs is deleted by the bucket's lifecycle
   * rule 24 hours later. Prefer {@link uploadDocument}, which runs all three
   * steps; reach for this only when the PUT has to happen somewhere this
   * client cannot see (a background transfer, a native uploader).
   *
   * Throws {@link ApiValidationException} on a 400 — per-field messages keyed
   * `kind`, `fileName`, `contentType`, `byteSize`. Throws a plain
   * {@link ApiException} (404) when the case is unknown *or* not the caller's;
   * see {@link getCase}.
   */
  async createDocument(
    caseId: string,
    request: CreateDocumentRequest,
  ): Promise<CreateDocumentResult> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#documentsUrl(caseId), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(createDocumentRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 201);
    return {
      document: documentFromJson(childObject(decoded, 'document')),
      upload: uploadFromJson(childObject(decoded, 'upload')),
    };
  }

  /**
   * `GET /v1/cases/{caseId}/documents` — every document of one case, newest
   * first.
   *
   * Not paginated (the answer is bounded by one case's paperwork), so this
   * returns the array itself rather than a result object with a cursor.
   *
   * **Pending documents are included**, and filtering them out here would be a
   * mistake: a row whose upload never finished is the case's own record of a
   * file the user tried to add, and {@link Document.status} is what lets the UI
   * offer a retry instead of losing it silently.
   */
  async listDocuments(caseId: string): Promise<readonly Document[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#documentsUrl(caseId), {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireDocumentArray(decoded, 'documents');
  }

  /**
   * `GET /v1/cases/{caseId}/documents/{documentId}/url` — a short-lived URL
   * that serves one document's bytes.
   *
   * Ask at the moment of use and do not cache: the URL expires in minutes, and
   * it is a bearer capability — anything holding it can read the document, so
   * it does not belong in a log, a query string you control, or persisted
   * state. A fresh one is a single round trip.
   *
   * A `'pending'` document has a record but no object: the URL mints fine and
   * answers 404 when followed. Check {@link Document.status} first.
   */
  async getDocumentUrl(caseId: string, documentId: string): Promise<DocumentDownload> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#documentUrl(caseId, documentId)}/url`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return {
      url: requireString(decoded, 'url'),
      method: requireString(decoded, 'method'),
      expiresAt: requireString(decoded, 'expiresAt'),
    };
  }

  /**
   * `POST /v1/cases/{caseId}/documents/{documentId}/complete` — tell the API
   * the PUT finished, and get the confirmed record back.
   *
   * **This is the step that keeps the document.** The server checks the object
   * really is in the bucket, clears the tag the bucket's reaper filters on,
   * and writes the record back as `'stored'` with the size S3 actually
   * counted. Until it runs, the object still carries `upload=unconfirmed` and
   * is deleted 24 hours after it was written.
   *
   * Idempotent — a client that retries because it lost the response gets the
   * same record.
   *
   * Throws a plain {@link ApiException} with `statusCode` **409** when the
   * object is not in the bucket, which means the bytes never arrived: the
   * record stays `'pending'` and the honest next move is to upload again, not
   * to retry this call. {@link isUploadIncomplete} is that check.
   */
  async completeDocument(caseId: string, documentId: string): Promise<Document> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#documentUrl(caseId, documentId)}/complete`, {
      method: 'POST',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return documentFromJson(childObject(decoded, 'document'));
  }

  /**
   * `DELETE /v1/cases/{caseId}/documents/{documentId}` — remove a document
   * from its case and make its bytes unreachable.
   *
   * Answers **204 with no body**, so this resolves to nothing: there is no
   * record to hand back, and echoing one would invite treating the response as
   * the document.
   *
   * "Unreachable", not "destroyed": the bucket is versioned, so the object
   * stops resolving immediately while the bytes remain as a noncurrent version
   * for 30 days. That is the answer a caller asking under a retention or
   * erasure obligation needs.
   *
   * Throws a plain {@link ApiException} (404) for an unknown document, an
   * unknown case, or a case that is not the caller's — all four the same way.
   */
  async deleteDocument(caseId: string, documentId: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#documentUrl(caseId, documentId), {
      method: 'DELETE',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /**
   * Upload a document end to end: create the record, PUT the bytes to the
   * presigned URL, and confirm the upload. Resolves to the **confirmed**
   * record — `status: 'stored'`, with the byte count S3 reported rather than
   * the one that was declared.
   *
   * ```ts
   * const document = await client.uploadDocument(caseId, {
   *   file,
   *   fileName: 'bank-statement-june.pdf',
   *   kind: 'bank_statement',
   *   contentType: 'application/pdf',
   * });
   * ```
   *
   * **Why this method exists rather than three calls at the call site.** The
   * upload is a two-step transaction and the second step is not optional. Every
   * presigned PUT is signed with an `upload=unconfirmed` tag, and the bucket
   * deletes objects still carrying that tag after 24 hours. Confirming is the
   * only thing that clears it. So a caller who creates a document, uploads the
   * bytes, and skips {@link completeDocument} gets a case that lists a
   * `'pending'` document today and, tomorrow, the same record with its bytes
   * gone for good — no error at any point, and nothing to recover. Running the
   * three steps here is what makes that unreachable by accident.
   *
   * **On a partial failure this deliberately leaves the pending record in
   * place.** If the PUT or the confirm throws, the document is still listed as
   * `'pending'`, which is the truth: the user tried to add a file and it did
   * not finish. They can see it and retry it, and if they do neither the
   * lifecycle rule cleans it up within a day. Deleting the record on the way
   * out of a failure would hide a retryable state and lose the file name the
   * user chose. Callers that want it gone can call {@link deleteDocument}.
   *
   * The PUT goes out with **exactly** the headers the API returned and nothing
   * else — no `Authorization`, no `Accept`. Those headers are signed, the URL
   * is itself the credential, and any deviation is a 403 from S3. A failed PUT
   * throws an {@link ApiException} carrying S3's status and body (an XML error
   * document, not the API's JSON envelope).
   *
   * A 409 from the confirm step means the bytes never arrived — see
   * {@link completeDocument} and {@link isUploadIncomplete}.
   */
  async uploadDocument(caseId: string, options: UploadDocumentOptions): Promise<Document> {
    const created = await this.createDocument(caseId, {
      kind: options.kind,
      fileName: options.fileName,
      contentType: options.contentType,
      // From the bytes, never from the caller: this number is bound into the
      // signature, so a declared size that disagrees with the body is a 403
      // with nothing in it to explain why.
      byteSize: options.file.size,
      ...(options.requestId === undefined ? {} : { requestId: options.requestId }),
    });

    // The raw transport, NOT #protectedHeaders. A presigned URL carries its own
    // authority in the query string; an Authorization header alongside it makes
    // S3 authenticate the request that way instead and the signature check
    // fails. The injected FetchLike keeps this stubbable in tests all the same.
    const uploaded = await this.#fetch(created.upload.url, {
      method: created.upload.method,
      // Spread verbatim. Nothing is added, nothing is renamed, and the map is
      // not enumerated by key anywhere in this package — a header the server
      // starts signing tomorrow rides along unchanged.
      headers: { ...created.upload.headers },
      body: options.file,
    });
    if (!uploaded.ok) {
      throw new ApiException({
        statusCode: uploaded.status,
        body: await uploaded.text(),
        message: `the presigned upload failed with status ${uploaded.status}`,
      });
    }

    return this.completeDocument(caseId, created.document.id);
  }

  // ── Document request checklists (ADR 0023 PR 5 / #364) ────────────

  /**
   * `GET /v1/firm/document-checklist` — the documents the firm asks every
   * client for, and the shipped default beside them. `firm_administration`
   * at `view_only`.
   */
  async getFirmDocumentChecklist(): Promise<FirmDocumentChecklist> {
    return this.#checklistCall('GET');
  }

  /**
   * `PUT /v1/firm/document-checklist` — save the whole list. Throws
   * {@link ApiValidationException} on a 400, keyed `items.<index>.<field>`.
   * `firm_administration` at `add_edit`.
   */
  async saveFirmDocumentChecklist(
    request: SaveDocumentChecklistRequest,
  ): Promise<FirmDocumentChecklist> {
    return this.#checklistCall('PUT', { items: request.items.map(newChecklistItemToJson) });
  }

  /** `DELETE /v1/firm/document-checklist` — back to the shipped default. Idempotent. */
  async resetFirmDocumentChecklist(): Promise<FirmDocumentChecklist> {
    return this.#checklistCall('DELETE');
  }

  async #checklistCall(
    method: 'GET' | 'PUT' | 'DELETE',
    body?: Record<string, unknown>,
  ): Promise<FirmDocumentChecklist> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/document-checklist`, {
      method,
      headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return firmDocumentChecklistFromJson(await decodeExpected(response, 200));
  }

  /** `/v1/cases/{caseId}/document-requests`. */
  #documentRequestsUrl(caseId: string): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/document-requests`;
  }

  /**
   * `GET /v1/cases/{caseId}/document-requests` — every request of the case,
   * in the order asked, with arrived-vs-outstanding progress. `documents` at
   * `view_only`.
   */
  async listDocumentRequests(caseId: string): Promise<CaseDocumentRequests> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#documentRequestsUrl(caseId), {
      method: 'GET',
      headers,
    });
    return caseDocumentRequestsFromJson(await decodeExpected(response, 200));
  }

  /** `POST /v1/cases/{caseId}/document-requests` — ask for one more document. 201. */
  async addDocumentRequest(caseId: string, item: NewChecklistItem): Promise<DocumentRequest> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#documentRequestsUrl(caseId), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(newChecklistItemToJson(item)),
    });
    return documentRequestFromJson(await decodeExpected(response, 201));
  }

  /**
   * `POST /v1/cases/{caseId}/document-requests/from-checklist` — request
   * every entry of the firm's checklist the case has not already asked for.
   * Safe to repeat; `added` says how many this call created.
   */
  async applyDocumentChecklist(caseId: string): Promise<ApplyChecklistResult> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#documentRequestsUrl(caseId)}/from-checklist`, {
      method: 'POST',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return { ...caseDocumentRequestsFromJson(decoded), added: requireNumber(decoded, 'added') };
  }

  /**
   * `PATCH /v1/cases/{caseId}/document-requests/{requestId}` — waive or
   * reopen. `received` is not settable: a completed upload is what
   * receives a request.
   */
  async setDocumentRequestStatus(
    caseId: string,
    requestId: string,
    status: 'requested' | 'waived',
  ): Promise<DocumentRequest> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#documentRequestsUrl(caseId)}/${encodeURIComponent(requestId)}`,
      {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      },
    );
    return documentRequestFromJson(await decodeExpected(response, 200));
  }

  /** `DELETE /v1/cases/{caseId}/document-requests/{requestId}` — 204; its documents stay. */
  async deleteDocumentRequest(caseId: string, requestId: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#documentRequestsUrl(caseId)}/${encodeURIComponent(requestId)}`,
      { method: 'DELETE', headers },
    );
    await expectNoContent(response, 204);
  }

  /**
   * `GET /v1/portal/document-requests` — the CLIENT side: what the firm
   * asked this client for, each with their own uploads against it, and the
   * progress. Called with a portal session's token.
   */
  async getPortalDocumentRequests(): Promise<PortalDocumentRequests> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/portal/document-requests`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return {
      requests: requireArrayOf(
        decoded,
        'requests',
        'PortalDocumentRequest',
        (item): PortalDocumentRequest => ({
          id: requireString(item, 'id'),
          title: requireString(item, 'title'),
          kind: requireString(item, 'kind'),
          description: requireNullableString(item, 'description'),
          status: requireChoice(item, 'status', DOCUMENT_REQUEST_STATUSES),
          uploads: requireArrayOf(item, 'uploads', 'PortalUpload', portalUploadFromJson),
        }),
      ),
      progress: documentRequestProgressFromJson(childObject(decoded, 'progress')),
    };
  }

  /**
   * `POST /v1/portal/documents` — step one of a client's upload, against
   * one request. Prefer {@link uploadPortalDocument}, which runs all three
   * steps for the reason {@link uploadDocument} gives.
   */
  async createPortalDocument(
    request: CreatePortalDocumentRequest,
  ): Promise<CreatePortalDocumentResult> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/portal/documents`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: request.requestId,
        fileName: request.fileName,
        contentType: request.contentType,
        byteSize: request.byteSize,
      }),
    });
    const decoded = await decodeExpected(response, 201);
    return {
      document: portalUploadFromJson(childObject(decoded, 'document')),
      upload: uploadFromJson(childObject(decoded, 'upload')),
    };
  }

  /**
   * `POST /v1/portal/documents/{documentId}/complete` — confirm the PUT;
   * this is what marks the request received. 409 when the bytes never
   * arrived ({@link isUploadIncomplete}).
   */
  async completePortalDocument(documentId: string): Promise<PortalUpload> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/portal/documents/${encodeURIComponent(documentId)}/complete`,
      { method: 'POST', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return portalUploadFromJson(childObject(decoded, 'document'));
  }

  /**
   * A client's upload end to end — create, PUT, complete — exactly as
   * {@link uploadDocument} runs the staff one, and leaving a pending record
   * on a partial failure for the same reason.
   */
  async uploadPortalDocument(options: UploadPortalDocumentOptions): Promise<PortalUpload> {
    const created = await this.createPortalDocument({
      requestId: options.requestId,
      fileName: options.fileName,
      contentType: options.contentType,
      byteSize: options.file.size,
    });
    const uploaded = await this.#fetch(created.upload.url, {
      method: created.upload.method,
      headers: { ...created.upload.headers },
      body: options.file,
    });
    if (!uploaded.ok) {
      throw new ApiException({
        statusCode: uploaded.status,
        body: await uploaded.text(),
        message: `the presigned upload failed with status ${uploaded.status}`,
      });
    }
    return this.completePortalDocument(created.document.id);
  }

  /**
   * `PUT /v1/cases/{caseId}/debtors/{filingRole}` — save one debtor of a case,
   * whole, and get the saved record back.
   *
   * **The whole record, every time.** This replaces rather than merges, so a
   * field left out of `debtor` is cleared. See {@link PutDebtorRequest} for why
   * the endpoint is a PUT.
   *
   * Every populated field needs a `provenance` entry or the API answers 400;
   * {@link staffTypedProvenance} builds that map.
   *
   * **Accepts 200 and 201, and nothing else in between.** The API answers 201
   * when the role had no record yet and 200 when it replaced one — the same
   * request either way, since an autosave neither knows nor cares which it is
   * doing. The two are listed explicitly rather than testing `response.ok`,
   * because "any 2xx" would quietly swallow a 202 or a 204 from a proxy that
   * never reached this endpoint, and then fail on the missing body with a
   * message about a malformed debtor.
   *
   * The distinction is deliberately not returned: nothing in the app branches
   * on it, and the record carries `created_at` and `updated_at` for anything
   * that would.
   *
   * Like {@link getCase}, a 404 means the case is unknown *or* not the
   * caller's; see that method's note.
   */
  async putDebtor(
    caseId: string,
    filingRole: FilingRole,
    debtor: PutDebtorRequest,
  ): Promise<Debtor> {
    const headers = await this.#protectedHeaders();
    // `filingRole` is a union of three URL-safe literals, so encoding it is a
    // no-op today. It is encoded anyway: this client is consumed from
    // JavaScript too, where the type says nothing at runtime, and a path
    // segment that reaches a URL unencoded is a rule with no exceptions.
    const url = `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/debtors/${encodeURIComponent(filingRole)}`;
    const response = await this.#fetch(url, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(putDebtorRequestToJson(debtor)),
    });
    const decoded = await decodeExpectedOneOf(response, [200, 201]);
    return debtorFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/debtors` — every debtor of one case, in the order
   * the forms print them (`debtor_1`, `debtor_2`, `non_filing_spouse`).
   *
   * The wire body is `{"debtors": [...]}`; this returns the array. There is no
   * pagination and no second key to carry — a case has at most three debtors —
   * so a result object would be an envelope with one thing in it, unlike
   * {@link ListCasesResult}, which exists to carry `nextCursor`.
   *
   * A case with no debtors saved yet is an empty array, not a 404. Like
   * {@link getCase}, a 404 means the case is unknown *or* not the caller's.
   */
  async listDebtors(caseId: string): Promise<readonly Debtor[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/debtors`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return requireDebtorArray(decoded, 'debtors');
  }

  /**
   * `PUT /v1/cases/{caseId}/debtors/{filingRole}/client` — link a firm client
   * to one debtor of a case (ADR 0022). The only way a debtor's `client_id`
   * changes after the case is opened: {@link putDebtor} keeps it.
   *
   * With no debtor in that role yet, the client is COPIED in (201) — how a
   * joint case gains its Debtor 2, since a questionnaire save can no longer
   * create one from nothing. With one already there, only the link moves
   * (200); the case's copied fields stay, and where they now disagree with
   * the client is {@link Debtor.differs_from_client}.
   *
   * Needs `intake` at `add_edit` and `clients` at `view_only`. Throws
   * {@link ApiValidationException} keyed `client_id` for an unknown, foreign
   * or archived client, or one already holding another role on this case.
   */
  async linkDebtorClient(
    caseId: string,
    filingRole: FilingRole,
    clientId: string,
  ): Promise<Debtor> {
    const headers = await this.#protectedHeaders();
    const url = `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/debtors/${encodeURIComponent(filingRole)}/client`;
    const response = await this.#fetch(url, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId }),
    });
    const decoded = await decodeExpectedOneOf(response, [200, 201]);
    return debtorFromJson(decoded);
  }

  /**
   * `POST /v1/cases/{caseId}/debtors/{filingRole}/copy-from-client` — ADR
   * 0022's *re-copy from client*: the debtor's copied fields (name, other
   * names, both addresses, phone, mobile, email) are overwritten with the
   * linked client's, each with `client` provenance again, and the saved
   * debtor comes back (its `differs_from_client` now `[]`). The case's own
   * answers — venue, counselling, the signature date, the tax ID — are
   * untouched. No body.
   *
   * Throws a plain {@link ApiException} with `statusCode` **409** when the
   * case is filed (changing a filed petition is an amendment) or the debtor
   * has no linked client, and {@link ApiValidationException} keyed
   * `client_id` when that client is archived. Needs `intake` at `add_edit`
   * and `clients` at `view_only`.
   */
  async copyDebtorFromClient(caseId: string, filingRole: FilingRole): Promise<Debtor> {
    return this.#debtorClientAct(caseId, filingRole, 'copy-from-client');
  }

  /**
   * `POST /v1/cases/{caseId}/debtors/{filingRole}/copy-to-client` — ADR
   * 0022's *update client from this case*: the linked client's copied fields
   * are overwritten with what this debtor now says (the client's own date of
   * birth, lead source and so on are kept). Answers the DEBTOR, unchanged
   * but for `differs_from_client`, now `[]`. No body.
   *
   * Allowed on a filed case — the petition does not change, the directory
   * does. Throws a plain {@link ApiException} with `statusCode` **409** when
   * the debtor has no linked client, and {@link ApiValidationException}
   * keyed `name` when the case's name is empty (a client needs one). Needs
   * `clients` at `add_edit`.
   */
  async copyDebtorToClient(caseId: string, filingRole: FilingRole): Promise<Debtor> {
    return this.#debtorClientAct(caseId, filingRole, 'copy-to-client');
  }

  async #debtorClientAct(
    caseId: string,
    filingRole: FilingRole,
    act: 'copy-from-client' | 'copy-to-client',
  ): Promise<Debtor> {
    const headers = await this.#protectedHeaders();
    const url = `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/debtors/${encodeURIComponent(filingRole)}/${act}`;
    const response = await this.#fetch(url, { method: 'POST', headers });
    const decoded = await decodeExpected(response, 200);
    return debtorFromJson(decoded);
  }

  /**
   * `POST /v1/cases/{caseId}/{collection}` — add one record to a generic case
   * collection (issue #249): creditors, claims, assets, employments,
   * income_summaries, households, expenses, dependents, codebtors,
   * sofa_entries. The server mints the id and answers 201 with the stored
   * record.
   *
   * The provenance rules are the debtor's, enforced identically: every
   * populated field needs an entry ({@link staffTypedProvenance} builds the
   * ordinary map), and machine-supplied values must be confirmed. Like
   * {@link getCase}, a 404 means the case is unknown *or* not the caller's.
   */
  async addCaseEntity<C extends CaseCollection>(
    caseId: string,
    collection: C,
    request: CaseEntityRequest<C>,
  ): Promise<CaseEntity<C>> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#collectionUrl(caseId, collection), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(caseEntityRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 201);
    return caseEntityFromJson<C>(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/{collection}` — every record of one collection in
   * one case, in creation order (the order the rows were added, which holds
   * still while someone works down the schedule).
   *
   * The wire body is `{"<collection>": [...]}`; this returns the array. No
   * pagination — the answer is bounded by one case's schedule, and the server
   * promises all of it.
   */
  async listCaseEntities<C extends CaseCollection>(
    caseId: string,
    collection: C,
  ): Promise<readonly CaseEntity<C>[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#collectionUrl(caseId, collection), {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireCaseEntityArray<C>(decoded, collection);
  }

  /**
   * `GET /v1/cases/{caseId}/{collection}/{entityId}` — one record. A 404
   * covers the unknown id, the foreign case, AND an id that belongs to a
   * different collection of the same case — none are distinguishable, by the
   * same anti-oracle rule {@link getCase} states.
   */
  async getCaseEntity<C extends CaseCollection>(
    caseId: string,
    collection: C,
    entityId: string,
  ): Promise<CaseEntity<C>> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#collectionUrl(caseId, collection)}/${encodeURIComponent(entityId)}`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return caseEntityFromJson<C>(decoded);
  }

  /**
   * `PUT /v1/cases/{caseId}/{collection}/{entityId}` — replace one record,
   * WHOLE: anything left out is gone, for the same invariant-1 reason
   * {@link putDebtor} states. There is no upsert — ids are server-minted, so
   * an id the server never issued answers 404 rather than creating.
   */
  async putCaseEntity<C extends CaseCollection>(
    caseId: string,
    collection: C,
    entityId: string,
    request: CaseEntityRequest<C>,
  ): Promise<CaseEntity<C>> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#collectionUrl(caseId, collection)}/${encodeURIComponent(entityId)}`,
      {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(caseEntityRequestToJson(request)),
      },
    );
    const decoded = await decodeExpected(response, 200);
    return caseEntityFromJson<C>(decoded);
  }

  /**
   * `DELETE /v1/cases/{caseId}/{collection}/{entityId}` — remove one record.
   * 204 with no body; a second delete of the same id answers 404.
   *
   * References are not cascaded server-side: a claim naming a deleted
   * creditor keeps its `creditor_id`, and the completeness gate (9.6) is
   * where the dangling reference becomes an error.
   */
  async deleteCaseEntity(
    caseId: string,
    collection: CaseCollection,
    entityId: string,
  ): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#collectionUrl(caseId, collection)}/${encodeURIComponent(entityId)}`,
      { method: 'DELETE', headers },
    );
    await expectNoContent(response, 204);
  }

  /**
   * `POST /v1/cases/{caseId}/notes` — add one note (issue 14.5 / #357), case-
   * level or anchored to a form. The server stamps `authorSubject`/
   * `authorName` from the caller's own token; {@link NoteRequest} carries
   * neither, so there is nothing to send and nothing to spoof.
   *
   * A STATIC segment, not {@link addCaseEntity} — `note`s are not a
   * {@link CaseCollection}; see the module comment above {@link NoteRequest}.
   */
  async addNote(caseId: string, note: NoteRequest): Promise<Note> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/notes`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(noteRequestToJson(note)),
      },
    );
    const decoded = await decodeExpected(response, 201);
    return noteFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/notes` — every note on the case, NEWEST FIRST
   * (the server's own order — the opposite of {@link listCaseEntities}, which
   * lists a schedule oldest first; a note is a running log, so the one just
   * left belongs at the top). The wire body is `{"notes": [...]}`; this
   * returns the array.
   */
  async listNotes(caseId: string): Promise<readonly Note[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/notes`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return requireNoteArray(decoded, 'notes');
  }

  /**
   * `PUT /v1/cases/{caseId}/notes/{noteId}` — replace a note's text and form
   * anchor, WHOLE, exactly as {@link putCaseEntity} replaces a collection
   * record. Authorship never changes here, including when a firm admin edits
   * a colleague's note — the server keeps the ORIGINAL author.
   *
   * A 403 means the caller is neither the note's author nor a firm admin —
   * see {@link ApiException.statusCode} — distinct from the 403 a missing
   * `notes` permission would answer, and from a 404, which this endpoint
   * still uses for a note the caller cannot even see (unknown id, or another
   * firm's case).
   */
  async putNote(caseId: string, noteId: string, note: NoteRequest): Promise<Note> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/notes/${encodeURIComponent(noteId)}`,
      {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(noteRequestToJson(note)),
      },
    );
    const decoded = await decodeExpected(response, 200);
    return noteFromJson(decoded);
  }

  /**
   * `DELETE /v1/cases/{caseId}/notes/{noteId}` — remove a note. Same
   * author-or-admin rule as {@link putNote}; 204 with no body, and a second
   * delete of the same id answers 404.
   */
  async deleteNote(caseId: string, noteId: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/notes/${encodeURIComponent(noteId)}`,
      { method: 'DELETE', headers },
    );
    await expectNoContent(response, 204);
  }

  /**
   * `GET /v1/cases/{caseId}/creditor-matrix` — generate the court's creditor
   * mailing matrix from the case's creditor records (issue #94).
   *
   * Always a 200: the outcome is either the file (`content` present,
   * `problems` empty) or the reasons there isn't one (`problems` non-empty,
   * `content` absent) — never both, and never a partial file. Like
   * {@link getCase}, a 404 means the case is unknown *or* not the caller's.
   */
  async getCreditorMatrix(caseId: string): Promise<CreditorMatrix> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/creditor-matrix`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return creditorMatrixFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/summary` — what this case is worth, what it owes,
   * and whether it could be filed today.
   *
   * The case overview's one read. It is a separate endpoint rather than fields
   * on {@link getCase} because it is expensive in a way the case record is
   * not: every total is computed across the case's collections, so the server
   * reads all of them. A caller who wants the chapter and district should call
   * {@link getCase}.
   *
   * `readyToFile` comes from the same gate `packet_assembly` runs, so it and
   * the assembler cannot disagree. Like {@link getCase}, a 404 means the case
   * is unknown *or* not the caller's.
   */
  async getCaseSummary(caseId: string): Promise<CaseSummary> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/summary`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return caseSummaryFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/liens` — what each secured claim is secured by
   * and what each asset carries (issue #345): the claim read path for the
   * derived collateral figures.
   *
   * The generic collection routes never special-case a kind, so a claim's
   * secured and unsecured portions — arithmetic over the claim, its asset and
   * the liens senior to it — do not ride on {@link getCaseEntity}. They come
   * from here: one light read of the assets and the claims, the same
   * function B106D prints Column B from. Fetch it beside a claim or an
   * asset; **never add the figures up in a screen** (ADR 0001).
   *
   * The summary carries the same block for the overview, but runs the whole
   * completeness gate to get there; a form under a preparer's cursor should
   * call this. Like {@link getCase}, a 404 means the case is unknown *or*
   * not the caller's.
   */
  async getCaseLiens(caseId: string): Promise<CaseLiens> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/liens`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return caseLiensFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/exemption-analysis` — the Schedule C workbench's
   * read (issue #346): the statutes this case may claim under given its
   * election and expected filing date, what it has claimed against each, and
   * every asset's value − liens − claimed, all computed server-side.
   *
   * NOT `/exemptions`: that URL is the exemption records' own collection
   * route ({@link listCaseEntities} with `'exemptions'`), which the panel
   * still uses to add and remove claims. Fetch this beside an asset, and
   * **never add the figures up in a screen** (ADR 0001).
   *
   * Always 200 with `problems` for what could not resolve. Like
   * {@link getCase}, a 404 means the case is unknown *or* not the caller's.
   */
  async getCaseExemptionAnalysis(caseId: string): Promise<ExemptionAnalysis> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/exemption-analysis`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return exemptionAnalysisFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/standards` — the published IRS National and
   * Local Standards for the case's own jurisdiction and household (issue
   * #348), for display beside Schedule J's health-care and transportation
   * lines while a preparer types.
   *
   * Always resolves to 200; read {@link CaseStandards.problems} before
   * rendering a `null` figure as zero — a case with no Debtor 1 or no county
   * on file yet is simply too early for this lookup, not an error. Like
   * {@link getCaseSummary}, a 404 means the case is unknown *or* not the
   * caller's.
   */
  async getCaseStandards(caseId: string): Promise<CaseStandards> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/standards`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return caseStandardsFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/means-test` — the § 707(b) trace for the case
   * as of its expected filing date (issue #349): CMI by line and column
   * with the window used, the median comparison, and for an above-median
   * debtor the B122A-2 lines and the presumption result, every figure
   * naming where it came from. Run by the same code path the packet's
   * B122A-1/A-2 use, so the screen and the forms never disagree.
   *
   * Always resolves to 200; read {@link CaseMeansTest.problems} when
   * `outcome` is `undetermined`. Like {@link getCaseSummary}, a 404 means
   * the case is unknown *or* not the caller's.
   */
  async getCaseMeansTest(caseId: string): Promise<CaseMeansTest> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/means-test`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return caseMeansTestFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/plan-calculation` — the stored Chapter 13 plan's
   * figures (issue 16.2 / #366): the waterfall by class and payee,
   * feasibility, and the § 1325(a)(4) liquidation test, every figure naming
   * the claim, plan field or rule it came from. The plan itself is the
   * `plans` collection ({@link addCaseEntity} / {@link putCaseEntity}).
   *
   * Always resolves to 200 on a reachable case; read
   * {@link PlanCalculation.problems} for what is still missing. A 404 means
   * the case is unknown *or* not the caller's.
   */
  async getCasePlanCalculation(caseId: string): Promise<PlanCalculation> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/plan-calculation`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return planCalculationFromJson(decoded);
  }

  /**
   * `POST /v1/cases/{caseId}/plan-calculation` — unsaved alternatives, each
   * calculated against the same case, in the order sent (at most five).
   * Writes nothing: adopting one is an ordinary confirmed write of its
   * body to `plans`. A malformed scenario is a 400 whose field paths read
   * `scenarios[<n>].plan.<field>`.
   */
  async calculatePlanScenarios(
    caseId: string,
    scenarios: readonly PlanScenarioRequest[],
  ): Promise<readonly PlanScenario[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/plan-calculation`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenarios: scenarios.map((scenario) => ({
            ...(scenario.label === undefined ? {} : { label: scenario.label }),
            plan: caseEntityRequestToJson(scenario.plan),
          })),
        }),
      },
    );
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'scenarios', 'PlanScenario', planScenarioFromJson);
  }

  /**
   * `GET /v1/cases/{caseId}/packets` — every assembled Chapter 7 packet of
   * this case, newest first (issue #96).
   *
   * Packets are produced by the `packet_assembly` pipeline job: trigger one
   * with {@link acceptCaseJob}, poll {@link getCaseJob} until it settles, and
   * the succeeded job's `result` names the packet this listing also shows.
   * Old packets stay listed — re-assembly creates rather than replaces.
   */
  async listCasePackets(caseId: string): Promise<readonly Packet[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#packetsUrl(caseId), {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requirePacketArray(decoded, 'packets');
  }

  /**
   * `GET /v1/cases/{caseId}/packets/{packetId}/url` — a short-lived URL that
   * serves one packet's bytes: the issue's "one download of the packet as
   * filed-ready PDFs", a zip of the full form set plus the creditor matrix.
   *
   * The same ask-at-the-moment-of-use rule as {@link getDocumentUrl}: it
   * expires in minutes and is a bearer capability, so never cache or log it.
   */
  async getPacketUrl(caseId: string, packetId: string): Promise<PacketDownload> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#packetsUrl(caseId)}/${encodeURIComponent(packetId)}/url`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return {
      url: requireString(decoded, 'url'),
      method: requireString(decoded, 'method'),
      expiresAt: requireString(decoded, 'expiresAt'),
    };
  }

  /** `/v1/cases/{caseId}/packets`, with the id encoded exactly once. */
  #packetsUrl(caseId: string): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/packets`;
  }

  /**
   * `GET /v1/cases/{caseId}/forms` — the forms hub (issue 13.2 / #343): every
   * form this case's chapter and pin require, each with its item count or
   * dollar total (where the hub defines one) and the completeness problems
   * that belong to it, grouped per form rather than flattened.
   *
   * Built entirely from the same gate {@link getCaseSummary} and
   * {@link acceptCaseJob}'s `packet_assembly` kind run — a form listed here
   * with no problems is a form the packet would actually include. Like
   * {@link getCase}, a 404 means the case is unknown *or* not the caller's.
   */
  async listCaseForms(caseId: string): Promise<readonly CaseForm[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/forms`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'forms', 'CaseForm', caseFormFromJson);
  }

  /**
   * `GET /v1/cases/{caseId}/filing-set` — the filing set and hand-off
   * checklist for the case's court (ADR 0024 build PR 3): the documents in
   * the court's docket order and upload names, each checked against the
   * court's size, text-layer and page-size rules, and a checklist saying
   * what is ready, what is missing and why, and where in the app to fix it.
   * Files nothing. Like {@link getCase}, a 404 means the case is unknown
   * *or* not the caller's.
   */
  async getCaseFilingSet(caseId: string): Promise<FilingSet> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/filing-set`,
      { method: 'GET', headers },
    );
    return filingSetFromJson(await decodeExpected(response, 200));
  }

  /**
   * `GET /v1/cases/{caseId}/filing-approval` — what an approval of this
   * case's filing would cover (ADR 0024, guardrail 1: the court, the
   * documents in docket order with sizes and digests, the checklist, the fee
   * handling, and the digest over it all) and the case's current approval.
   * An approval whose filing set has changed since comes back `voided`
   * (`changed`). Needs `electronic_filing` at `view_only`.
   */
  async getFilingApproval(caseId: string): Promise<FilingApprovalView> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/filing-approval`,
      { method: 'GET', headers },
    );
    return filingApprovalViewFromJson(await decodeExpected(response, 200));
  }

  /**
   * `POST /v1/cases/{caseId}/filing-approval` — approve exactly the filing
   * set the caller was shown, named by its `digest`. Throws
   * {@link ApiReauthenticationRequiredException} when the sign-in is not
   * recent (sign in again with a forced prompt, then retry); a 409 means the
   * filing set changed since it was shown, has a blocker (`FilingSetNotReady`,
   * with `blockers`), or is already being filed; a 403 that the caller holds
   * no login of their own for this court, or no current authorization.
   * `credentialId` is needed only when the caller has two logins for the
   * court. Needs `electronic_filing` at `add_edit`.
   */
  async approveFiling(
    caseId: string,
    approval: { readonly digest: string; readonly credentialId?: string },
  ): Promise<FilingApprovalView> {
    const headers = await this.#protectedHeaders();
    const body: Record<string, string> = { digest: approval.digest };
    if (approval.credentialId !== undefined) {
      body.credential_id = approval.credentialId;
    }
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/filing-approval`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    return filingApprovalViewFromJson(await decodeExpected(response, 201));
  }

  /**
   * `DELETE /v1/cases/{caseId}/filing-approval` — cancel the pending
   * approval before the filing worker uses it. A 409 means nothing is
   * pending. Needs `electronic_filing` at `view_only`: stopping a filing only
   * ever takes authority away.
   */
  async cancelFilingApproval(caseId: string): Promise<FilingApprovalView> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/filing-approval`,
      { method: 'DELETE', headers },
    );
    return filingApprovalViewFromJson(await decodeExpected(response, 200));
  }

  /**
   * `POST /v1/cases/{caseId}/filings/{filingId}/resolution` (ADR 0024 PR 8)
   * — record what the court's docket shows for a handed-back or
   * unknown-outcome filing. ALWAYS sends `docket_checked: true`: call it
   * only once the attorney has confirmed they checked the court's own
   * docket. `filed` files the case with the number and petition date given;
   * `not_filed` frees it for a new approval. A 403 means the caller is not
   * the filing's attorney; a 409 (`ResolutionRefused`, with `reason`) that
   * it is already resolved (`not_resolvable`), the court confirmed it
   * (`court_confirmed`), or the attempt may still be live
   * (`attempt_may_be_live`); a 400 names the field. Returns the
   * {@link FilingApprovalView}, as `getFilingApproval` does.
   */
  async resolveFiling(
    caseId: string,
    filingId: string,
    resolution: FilingResolutionRequest,
  ): Promise<FilingApprovalView> {
    const headers = await this.#protectedHeaders();
    const body: Record<string, string | boolean> = {
      outcome: resolution.outcome,
      docket_checked: true,
    };
    if (resolution.outcome === 'filed') {
      body.case_number = resolution.caseNumber;
      body.filed_at = resolution.filedAt;
      if (resolution.confirmationDocumentId !== undefined) {
        body.confirmation_document_id = resolution.confirmationDocumentId;
      }
    }
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/filings/${encodeURIComponent(
        filingId,
      )}/resolution`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    return filingApprovalViewFromJson(await decodeExpected(response, 200));
  }

  /**
   * `GET /v1/cases/{caseId}/forms/{form}/preview` — render exactly one form
   * through the same fill engine `packet_assembly` uses, and mint a
   * short-lived URL to the PDF.
   *
   * Always 200: the outcome is either the URL ({@link FormPreview.problems}
   * empty) or every reason the form could not render yet ({@link
   * FormPreview.url} absent) — never both, and never a partial form, the
   * creditor-matrix route's own contract applied to one form.
   *
   * `form` is the SHORT key ({@link CaseForm.form}, e.g. `'b106ab'`), not the
   * `'form/…'` series id {@link CaseForm.series} carries. A form this case
   * does not currently file (an unknown key, or one `listCaseForms` is not
   * showing right now — B106J-2 with no separate household, B122A-2 below
   * the median) is a 404: the same not-part-of-this-case reading a foreign
   * packet id gets.
   *
   * `options` (issue 13.11) is the query-string spelling of the same output
   * options {@link acceptCaseJob}'s `outputOptions` carries, minus `forms` —
   * this route already names one form — via {@link formPreviewQuery}. Omitted
   * entirely renders the plain bytes, exactly as before this option existed.
   */
  async getCaseFormPreview(
    caseId: string,
    form: string,
    options: FormPreviewOptions = {},
  ): Promise<FormPreview> {
    const headers = await this.#protectedHeaders();
    const query = formPreviewQuery(options).toString();
    const url = `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/forms/${encodeURIComponent(form)}/preview${query === '' ? '' : `?${query}`}`;
    const response = await this.#fetch(url, { method: 'GET', headers });
    const decoded = await decodeExpected(response, 200);
    return formPreviewFromJson(decoded);
  }

  /**
   * The base URL of one collection. `collection` is a union of URL-safe
   * literals, encoded anyway — the same rule {@link putDebtor} states about
   * its role segment.
   */
  #collectionUrl(caseId: string, collection: CaseCollection): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/${encodeURIComponent(collection)}`;
  }

  /**
   * `GET /v1/firm` — the firm's own record (issue #217).
   *
   * Administrators only (`firm_administration` at `view_only`). The name it
   * returns is the same row `/v1/me` reads, so this is what every member's
   * header already shows. See {@link Firm} for what the tenant shape
   * deliberately does not carry.
   */
  async getFirm(): Promise<Firm> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return firmFromJson(decoded);
  }

  /**
   * `PATCH /v1/firm` — rename the firm (issue #217).
   *
   * `firm_administration` at `add_edit`. Name only — {@link UpdateFirmRequest}
   * owns why `status` is absent and never joins. The new name reaches every
   * member on their next `/v1/me`; nothing else needs invalidating. Throws
   * {@link ApiValidationException} on a 400 with a per-field message.
   */
  async updateFirm(request: UpdateFirmRequest): Promise<Firm> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(updateFirmRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 200);
    return firmFromJson(decoded);
  }

  /**
   * `GET /v1/firm/questionnaire` — which questionnaire sections the firm's
   * clients see, and the instructions they read (ADR 0023 PR 3). Every
   * section, switched off or not: staff always see all of them.
   *
   * `firm_administration` at `view_only`, like {@link getFirm}.
   */
  async getFirmQuestionnaire(): Promise<FirmQuestionnaire> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/questionnaire`, {
      method: 'GET',
      headers,
    });
    return firmQuestionnaireFromJson(await decodeExpected(response, 200));
  }

  /**
   * `PUT /v1/firm/questionnaire` — save the whole config, every section once.
   * Answers with what was stored, normalised (blank instructions read back
   * as `null`). `firm_administration` at `add_edit`. Throws
   * {@link ApiValidationException} on a 400, keyed `sections.<id>.<field>`.
   */
  async saveFirmQuestionnaire(request: SaveFirmQuestionnaireRequest): Promise<FirmQuestionnaire> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/questionnaire`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sections: request.sections.map((section) => ({
          id: section.id,
          enabled: section.enabled,
          instructions: section.instructions,
        })),
      }),
    });
    return firmQuestionnaireFromJson(await decodeExpected(response, 200));
  }

  /**
   * `DELETE /v1/firm/questionnaire` — reset to the defaults: every section
   * on, every instruction the catalogue's. Idempotent; answers with the
   * default view. `firm_administration` at `add_edit`.
   */
  async resetFirmQuestionnaire(): Promise<FirmQuestionnaire> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/questionnaire`, {
      method: 'DELETE',
      headers,
    });
    return firmQuestionnaireFromJson(await decodeExpected(response, 200));
  }

  /**
   * `GET /v1/firm/directory` — everyone in the caller's firm, as names.
   *
   * Available to anyone who can view cases, not only administrators, because
   * this is what turns a subject into a person: {@link Case.createdBy} and
   * every {@link CaseAssignee} are Cognito subjects, and without this the case
   * list reads "opened by 00000000-0000-…".
   *
   * Includes colleagues whose accounts are DISABLED. A case opened by somebody
   * who has since left still names them, and dropping them here would turn
   * that into an unresolvable id — this is for rendering history, not for
   * populating a picker.
   *
   * Throws {@link ApiException} (403) when the caller is in no firm, or their
   * firm has not granted them `cases`.
   */
  async listFirmDirectory(): Promise<readonly FirmColleague[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/directory`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'people', 'FirmColleague', (element) => ({
      subject: requireString(element, 'subject'),
      firstName: requireString(element, 'firstName'),
      lastName: requireString(element, 'lastName'),
      displayName: requireString(element, 'displayName'),
      role: requireFirmRole(element, 'role'),
      signatureBlock: nullableSignatureBlock(element, 'signatureBlock'),
    }));
  }

  /**
   * `GET /v1/courts` — the court registry (issue #360): the districts and
   * divisions a case may name, resolved as of today. Authenticated, every
   * member of a firm, no feature gate; a caller in no firm is a 403 like
   * everywhere else. Read-only — the registry is committed data the API
   * ships (ADR 0014), and this is the list the create form's pickers read.
   */
  async listCourts(): Promise<CourtRegistry> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/courts`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return {
      releaseId: requireString(decoded, 'releaseId'),
      effectiveDate: requireString(decoded, 'effectiveDate'),
      districts: requireArrayOf(decoded, 'districts', 'CourtDistrict', courtDistrictFromJson),
    };
  }

  /**
   * `GET /v1/firm/users` — the firm's whole staff list, with everything on it.
   *
   * Administrators only (`firm_administration`). For rendering a name, use
   * {@link listFirmDirectory} instead: it needs no administrative permission
   * and carries no email addresses.
   */
  async listFirmUsers(): Promise<readonly FirmUser[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/users`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'users', 'FirmUser', firmUserFromJson);
  }

  /**
   * `POST /v1/firm/users` — add a colleague to the caller's firm.
   *
   * The server creates their Cognito account and emails them a temporary
   * password; **nothing in this flow returns or reveals it**, here or on the
   * server. There is no firm id in the request — the colleague joins the
   * caller's own firm, which is not a value a client gets to choose.
   *
   * Throws {@link ApiValidationException} on a 400 (per-field: `email`,
   * `firstName`, `lastName`, `role`, `isAdmin`, `accessAllCases`,
   * `permissions`), and a
   * plain {@link ApiException} with status 409 when the address already has an
   * Insolvia account.
   */
  async addFirmUser(request: AddFirmUserRequest): Promise<FirmUser> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/users`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(addFirmUserRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 201);
    return firmUserFromJson(decoded);
  }

  /**
   * `PATCH /v1/firm/users/{subject}` — change a colleague's standing.
   *
   * **`permissions` replaces the stored map** — see
   * {@link UpdateFirmUserRequest}.
   *
   * Throws {@link ApiException} with status **409** when the change would
   * leave the firm with no active administrator. That is not a permission
   * failure and should not be reported as one: self-signup is disabled, so
   * such a firm could not appoint one back. Surface it as "appoint another
   * administrator first".
   *
   * A 404 means the subject is not in the caller's firm *or* does not exist —
   * the two are deliberately indistinguishable.
   */
  async updateFirmUser(subject: string, request: UpdateFirmUserRequest): Promise<FirmUser> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#firmUserUrl(subject), {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(updateFirmUserRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 200);
    return firmUserFromJson(decoded);
  }

  /**
   * `DELETE /v1/firm/users/{subject}` — remove a colleague from the firm.
   *
   * **Removes the membership, not the person.** Their Cognito account
   * survives, so what they get is a working sign-in and a 403 everywhere —
   * the same state as somebody who has not been added yet. Disabling
   * (`updateFirmUser(subject, { status: 'disabled' })`) is usually what a firm
   * actually wants, because it keeps the record and the history.
   *
   * 409 when it would leave the firm with no active administrator; 404 when
   * the subject is not in the caller's firm.
   */
  async removeFirmUser(subject: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#firmUserUrl(subject), {
      method: 'DELETE',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /**
   * `GET /v1/cases/{caseId}/portal/clients` — everyone ever invited to this
   * case's client portal (ADR 0023), revoked included, oldest first.
   *
   * Needs `client_portal` at `view_only` — hidden by default for every role.
   */
  async listPortalClients(caseId: string): Promise<readonly PortalClient[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/portal/clients`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'clients', 'PortalClient', portalClientFromJson);
  }

  /**
   * `POST /v1/cases/{caseId}/portal/invitation` — invite a debtor to this
   * case's client portal. Cognito mails the temporary password; the API mails
   * the context (which firm, where to sign in), and neither passes through
   * here.
   *
   * Throws {@link ApiException} with status **409** when the roles are held
   * by another client whose binding would be left with none, when the person
   * already has live access to a case, or when the address has an Insolvia
   * account that is not one of this firm's clients. Needs `client_portal` at
   * `add_edit`.
   */
  async invitePortalClient(
    caseId: string,
    request: InvitePortalClientRequest,
  ): Promise<PortalClient> {
    const headers = await this.#protectedHeaders();
    const body: Record<string, unknown> = {
      email: request.email,
      displayName: request.displayName,
    };
    if (request.roles !== undefined) body.roles = [...request.roles];
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/portal/invitation`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    const decoded = await decodeExpected(response, 201);
    return portalClientFromJson(decoded);
  }

  /**
   * `POST /v1/cases/{caseId}/portal/clients/{subject}/resend` — re-send an
   * invitation that has not been used yet. A **409** means the client has
   * already used the portal.
   */
  async resendPortalInvitation(caseId: string, subject: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#portalClientUrl(caseId, subject)}/resend`, {
      method: 'POST',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /**
   * `DELETE /v1/cases/{caseId}/portal/clients/{subject}` — withdraw a
   * client's access. Answers the binding, now `revoked`.
   */
  async revokePortalClient(caseId: string, subject: string): Promise<PortalClient> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#portalClientUrl(caseId, subject), {
      method: 'DELETE',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return portalClientFromJson(decoded);
  }

  /**
   * `GET /v1/portal/me` — the CLIENT side (ADR 0023). Construct the client
   * with the PORTAL session's token for this one: a staff token answers
   * **401** here, and a portal token answers 401 on every staff method.
   * A **403** means the signed-in person has no live access to a case.
   */
  async getPortalMe(): Promise<PortalMe> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/portal/me`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    const firm = optionalObject(decoded, 'firm');
    if (firm === undefined) {
      throw malformedField(decoded, 'firm', 'object');
    }
    const matter = optionalObject(decoded, 'case');
    if (matter === undefined) {
      throw malformedField(decoded, 'case', 'object');
    }
    return {
      subject: requireString(decoded, 'subject'),
      displayName: requireString(decoded, 'displayName'),
      roles: requireClientRoles(decoded, 'roles'),
      firm: { name: requireString(firm, 'name') },
      case: {
        chapter: requireCaseChapter(matter, 'chapter'),
        stage: requireCaseStatus(matter, 'stage'),
      },
    };
  }

  /**
   * `GET /v1/portal/questionnaire` — the CLIENT side (ADR 0023 PR 3): the
   * sections this client's firm shows them, in order, each with the
   * instructions in force. A section the firm switched off is absent. Called
   * with a portal session's token, like {@link getPortalMe}.
   */
  async getPortalQuestionnaire(): Promise<PortalQuestionnaire> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/portal/questionnaire`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return {
      sections: requireArrayOf(
        decoded,
        'sections',
        'PortalQuestionnaireSection',
        (section): PortalQuestionnaireSection => ({
          id: requireQuestionnaireSectionId(section, 'id'),
          title: requireString(section, 'title'),
          instructions: requireString(section, 'instructions'),
          questions: requireArrayOf(section, 'questions', 'PortalQuestion', portalQuestionFromJson),
        }),
      ),
    };
  }

  /**
   * `GET /v1/portal/answers` — the CLIENT's own answers, every status: the
   * questionnaire's resume state (ADR 0023 PR 4). Only this client's, and
   * only in sections the firm still shows. Portal token, like
   * {@link getPortalMe}.
   */
  async listPortalAnswers(): Promise<readonly PortalAnswer[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/portal/answers`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'answers', 'PortalAnswer', portalAnswerFromJson);
  }

  /**
   * `POST /v1/portal/answers` — answer one question. The answer is a
   * candidate in the firm's review queue, never case data. Throws
   * {@link ApiValidationException} on a 400, keyed `value.<input key>`,
   * `questionId` (not in this client's questionnaire — including a section
   * the firm switched off) or `filingRole`; a plain {@link ApiException}
   * with 409 when a one-answer question already has a pending answer
   * (change that one with {@link updatePortalAnswer}).
   */
  async createPortalAnswer(request: CreatePortalAnswerRequest): Promise<PortalAnswer> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/portal/answers`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questionId: request.questionId,
        ...(request.filingRole === undefined ? {} : { filingRole: request.filingRole }),
        value: request.value,
      }),
    });
    return portalAnswerFromJson(await decodeExpected(response, 201));
  }

  /**
   * `PUT /v1/portal/answers/{answerId}` — change a PENDING answer's value.
   * 409 once the firm has reviewed it (a change is then a new answer); 404
   * for anything that is not this client's own.
   */
  async updatePortalAnswer(answerId: string, value: PortalAnswerValue): Promise<PortalAnswer> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#portalAnswerUrl(answerId), {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    return portalAnswerFromJson(await decodeExpected(response, 200));
  }

  /**
   * `DELETE /v1/portal/answers/{answerId}` — withdraw a PENDING answer. The
   * row is kept, `withdrawn`; 409 once reviewed, 404 if not this client's.
   */
  async withdrawPortalAnswer(answerId: string): Promise<PortalAnswer> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#portalAnswerUrl(answerId), {
      method: 'DELETE',
      headers,
    });
    return portalAnswerFromJson(await decodeExpected(response, 200));
  }

  /** `/v1/portal/answers/{answerId}`, with the id encoded once. */
  #portalAnswerUrl(answerId: string): string {
    return `${this.#baseUrl}/v1/portal/answers/${encodeURIComponent(answerId)}`;
  }

  /** `/v1/cases/{caseId}/portal/clients/{subject}`, each segment encoded once. */
  #portalClientUrl(caseId: string, subject: string): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/portal/clients/${encodeURIComponent(subject)}`;
  }

  /** `/v1/firm/users/{subject}`, with the subject encoded exactly once. */
  #firmUserUrl(subject: string): string {
    return `${this.#baseUrl}/v1/firm/users/${encodeURIComponent(subject)}`;
  }

  /** `/v1/firm/creditors/{id}`, with the id encoded exactly once. */
  #libraryCreditorUrl(id: string): string {
    return `${this.#baseUrl}/v1/firm/creditors/${encodeURIComponent(id)}`;
  }

  /**
   * `GET /v1/firm/creditors` — the firm's whole reusable creditor library
   * (issue 13.9 / #350), for the case creditor form's picker and the
   * `/firm/creditors` manager screen alike.
   *
   * Needs `creditor_library` at `view_only`.
   */
  async listLibraryCreditors(): Promise<readonly LibraryCreditor[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/creditors`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'creditors', 'LibraryCreditor', libraryCreditorFromJson);
  }

  /**
   * `POST /v1/firm/creditors` — add a creditor to the firm's library.
   *
   * Needs `creditor_library` at `add_edit`. Throws {@link ApiValidationException}
   * on a 400 (per-field: `name`, `address.*`, `additional_notice_parties[n].*`).
   */
  async addLibraryCreditor(draft: LibraryCreditorDraft): Promise<LibraryCreditor> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/creditors`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(libraryCreditorDraftToJson(draft)),
    });
    const decoded = await decodeExpected(response, 201);
    return libraryCreditorFromJson(decoded);
  }

  /**
   * `PUT /v1/firm/creditors/{id}` — replace a library creditor's WHOLE
   * record. See {@link LibraryCreditorDraft} for why this is PUT, not PATCH.
   *
   * A 404 means the id is not in the caller's firm's library or does not
   * exist — deliberately indistinguishable, the same anti-oracle rule
   * {@link updateFirmUser} follows.
   */
  async updateLibraryCreditor(id: string, draft: LibraryCreditorDraft): Promise<LibraryCreditor> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#libraryCreditorUrl(id), {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(libraryCreditorDraftToJson(draft)),
    });
    const decoded = await decodeExpected(response, 200);
    return libraryCreditorFromJson(decoded);
  }

  /**
   * `DELETE /v1/firm/creditors/{id}` — remove a creditor from the library.
   *
   * Removes the LIBRARY ROW ONLY. Every case creditor already copied from it
   * keeps its own values — a library pick copies, it does not link (see
   * `insolvia_core.library_creditors`) — so nothing already saved on a case
   * changes.
   */
  async removeLibraryCreditor(id: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#libraryCreditorUrl(id), {
      method: 'DELETE',
      headers,
    });
    await expectNoContent(response, 204);
  }

  // -------------------------------------------------------------------------
  // The caller's own CM/ECF credential (ADR 0024, guardrail 3).
  // -------------------------------------------------------------------------

  /**
   * `GET /v1/me/filing-credentials` — the caller's OWN credentials in the
   * vault, as status views: never a password, never a seed. Needs
   * `electronic_filing` at `view_only` (hidden for every role by default).
   */
  async listFilingCredentials(): Promise<readonly FilingCredential[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/me/filing-credentials`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'credentials', 'FilingCredential', filingCredentialFromJson);
  }

  /**
   * `POST /v1/me/filing-credentials` — seal and store one credential for the
   * caller. The server answers the status view; nothing sent is echoed.
   * Throws {@link ApiValidationException} on a 400 (per field: `login`,
   * `password`, `totp_seed`, `courts`) and a 409 when that login is already
   * enrolled. Needs `electronic_filing` at `add_edit`.
   */
  async enrolFilingCredential(enrolment: FilingCredentialEnrolment): Promise<FilingCredential> {
    const headers = await this.#protectedHeaders();
    const body: Record<string, unknown> = {
      login: enrolment.login,
      password: enrolment.password,
      totp_seed: enrolment.totp_seed,
    };
    if (enrolment.courts !== undefined) body.courts = enrolment.courts;
    const response = await this.#fetch(`${this.#baseUrl}/v1/me/filing-credentials`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const decoded = await decodeExpected(response, 201);
    return filingCredentialFromJson(decoded);
  }

  /**
   * `DELETE /v1/me/filing-credentials/{id}` — revoke: the server DESTROYS the
   * sealed credential, and the filing worker can no longer open it. A 404
   * means the caller has no such credential.
   */
  async revokeFilingCredential(id: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/me/filing-credentials/${encodeURIComponent(id)}`,
      { method: 'DELETE', headers },
    );
    await expectNoContent(response, 204);
  }

  // -------------------------------------------------------------------------
  // The caller's written filing authorization (ADR 0024, guardrail 2).
  // -------------------------------------------------------------------------

  /**
   * `GET /v1/me/filing-authorization` — the text to read (version, digest,
   * body) and the caller's signature over it. Needs `electronic_filing` at
   * `view_only`.
   */
  async getFilingAuthorization(): Promise<FilingAuthorizationStatus> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/me/filing-authorization`, {
      method: 'GET',
      headers,
    });
    return filingAuthorizationFromJson(await decodeExpected(response, 200));
  }

  /**
   * `POST /v1/me/filing-authorization` — sign the text the caller was shown,
   * named by the `version` and `digest` it came with. Throws
   * {@link ApiReauthenticationRequiredException} when the caller's sign-in is
   * not recent (minutes, not the session's age): sign in again with a forced
   * prompt, then retry. A 409 means the text changed, or it is already
   * signed. Needs `electronic_filing` at `add_edit`.
   */
  async signFilingAuthorization(
    text: Pick<FilingAuthorizationText, 'version' | 'digest'>,
  ): Promise<FilingAuthorizationStatus> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/me/filing-authorization`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text_version: text.version, text_digest: text.digest }),
    });
    return filingAuthorizationFromJson(await decodeExpected(response, 201));
  }

  /**
   * `DELETE /v1/me/filing-authorization` — withdraw the signature, which
   * DESTROYS every filing credential the caller holds. Resolves to how many
   * were destroyed. A 404 means nothing was signed.
   */
  async withdrawFilingAuthorization(): Promise<number> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/me/filing-authorization`, {
      method: 'DELETE',
      headers,
    });
    return requireNumber(await decodeExpected(response, 200), 'credentials_revoked');
  }

  // -------------------------------------------------------------------------
  // The firm's client directory (ADR 0022 / #353).
  // -------------------------------------------------------------------------

  /** `/v1/firm/clients/{id}`, with the id encoded exactly once. */
  #firmClientUrl(id: string): string {
    return `${this.#baseUrl}/v1/firm/clients/${encodeURIComponent(id)}`;
  }

  /**
   * `GET /v1/firm/clients` — the firm's whole client directory, archived
   * clients included, ordered by surname then given name.
   *
   * Needs `clients` at `view_only`. Not access-logged (the list, like
   * `GET /v1/cases`); every single-record call below is.
   */
  async listFirmClients(): Promise<readonly FirmClient[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/clients`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'clients', 'FirmClient', firmClientFromJson);
  }

  /**
   * `POST /v1/firm/clients` — add a person to the directory. The new client
   * is `active`, and `created_by` is the caller.
   *
   * Needs `clients` at `add_edit`. Throws {@link ApiValidationException} on a
   * 400 (per-field: `name`, `date_of_birth`, `residence_address.*`,
   * `other_names_used[n].id`, …; `tax_id` if one was sent — it cannot be set
   * here).
   */
  async createFirmClient(draft: FirmClientDraft): Promise<FirmClient> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/clients`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(firmClientDraftToJson(draft)),
    });
    const decoded = await decodeExpected(response, 201);
    return firmClientFromJson(decoded);
  }

  /**
   * `GET /v1/firm/clients/{id}` — one client. A 404 means the id is not in
   * the caller's firm or does not exist — deliberately indistinguishable.
   */
  async getFirmClient(id: string): Promise<FirmClient> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#firmClientUrl(id), { method: 'GET', headers });
    const decoded = await decodeExpected(response, 200);
    return firmClientFromJson(decoded);
  }

  /**
   * `PUT /v1/firm/clients/{id}` — replace a client's WHOLE editable record;
   * see {@link FirmClientDraft}. The status, `created_by` and the tax ID are
   * kept. Needs `clients` at `add_edit`.
   */
  async updateFirmClient(id: string, draft: FirmClientDraft): Promise<FirmClient> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#firmClientUrl(id), {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(firmClientDraftToJson(draft)),
    });
    const decoded = await decodeExpected(response, 200);
    return firmClientFromJson(decoded);
  }

  /**
   * `PUT /v1/firm/clients/{id}/prospect-stage` — place a PROSPECT in the
   * funnel, or take them out of it with `null` (issue #355). A 409 means the
   * client has been retained (they have a case, or a retained date); a 404
   * that they are not in the caller's firm. Needs `clients: add_edit`.
   */
  async setFirmClientProspectStage(id: string, stage: ProspectStage | null): Promise<FirmClient> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#firmClientUrl(id)}/prospect-stage`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prospect_stage: stage }),
    });
    const decoded = await decodeExpected(response, 200);
    return firmClientFromJson(decoded);
  }

  /**
   * `PUT /v1/firm/clients/{id}/status` — archive a client (`'archived'`) or
   * bring one back (`'active'`). A status write, never a delete: there is no
   * way to delete a client through this API (ADR 0022). Needs `clients` at
   * `add_edit`.
   */
  async setFirmClientStatus(id: string, status: FirmClientStatus): Promise<FirmClient> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#firmClientUrl(id)}/status`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const decoded = await decodeExpected(response, 200);
    return firmClientFromJson(decoded);
  }

  /**
   * `GET /v1/firm/clients/{id}/cases` — the client's cases THAT THE CALLER
   * MAY SEE, newest first, each with the role the client holds (ADR 0022).
   * A case the caller is not linked to is simply absent — the response never
   * says how many were left out. A prospect's list is empty.
   *
   * Needs `clients` and `cases`, each at `view_only`. A 404 means the client
   * is not in the caller's firm or does not exist.
   */
  async listFirmClientCases(id: string): Promise<readonly FirmClientCase[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#firmClientUrl(id)}/cases`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'cases', 'FirmClientCase', firmClientCaseFromJson);
  }

  /**
   * `POST /v1/firm/clients/{survivorId}/merge` — fold `mergedId` INTO
   * `survivorId` (ADR 0022). The survivor keeps its id; every case of the
   * merged client — including ones the caller is not linked to — now names
   * the survivor, the debtors' copied details unchanged; the merged client is
   * archived with `merged_into`.
   *
   * Needs `clients` at `add_edit`. A 404 means the survivor is not in the
   * caller's firm. Throws {@link ApiValidationException} on a 400 keyed
   * `merged_client_id` (unknown client, or the same id twice), and a plain
   * {@link ApiException} with `statusCode` **409** when either client is
   * merged or archived, another merge involving either is in progress, or
   * both are debtors on one case — its `message` says which. Nothing is
   * written on any of these.
   */
  async mergeFirmClient(survivorId: string, mergedId: string): Promise<FirmClientMerge> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#firmClientUrl(survivorId)}/merge`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ merged_client_id: mergedId }),
    });
    const decoded = await decodeExpected(response, 200);
    return {
      client: firmClientFromJson(requireObject(decoded, 'client')),
      merged: firmClientFromJson(requireObject(decoded, 'merged')),
    };
  }

  // -------------------------------------------------------------------------
  // Events, the calendar and the feed (issue 14.6 / #358).
  // -------------------------------------------------------------------------

  /** `/v1/cases/{caseId}/events[/{id}]` or `/v1/firm/events[/{id}]`, encoded once. */
  #eventsUrl(caseId: string | null, eventId?: string): string {
    const base =
      caseId === null
        ? `${this.#baseUrl}/v1/firm/events`
        : `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/events`;
    return eventId === undefined ? base : `${base}/${encodeURIComponent(eventId)}`;
  }

  async #listEvents(caseId: string | null): Promise<readonly CalendarEvent[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#eventsUrl(caseId), { method: 'GET', headers });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'events', 'CalendarEvent', calendarEventFromJson);
  }

  async #addEvent(caseId: string | null, draft: CalendarEventDraft): Promise<CalendarEvent> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#eventsUrl(caseId), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(calendarEventDraftToJson(draft)),
    });
    return calendarEventFromJson(await decodeExpected(response, 201));
  }

  async #updateEvent(
    caseId: string | null,
    eventId: string,
    draft: CalendarEventDraft,
  ): Promise<CalendarEvent> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#eventsUrl(caseId, eventId), {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(calendarEventDraftToJson(draft)),
    });
    return calendarEventFromJson(await decodeExpected(response, 200));
  }

  async #dismissEvent(
    caseId: string | null,
    eventId: string,
    dismissed: boolean,
  ): Promise<CalendarEvent> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#eventsUrl(caseId, eventId), {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dismissed }),
    });
    return calendarEventFromJson(await decodeExpected(response, 200));
  }

  async #removeEvent(caseId: string | null, eventId: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#eventsUrl(caseId, eventId), {
      method: 'DELETE',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /**
   * `GET /v1/cases/{caseId}/events` — a case's events, hand-made and
   * generated, dismissed included, in start order. Gated by `events`
   * (`view_only`); a 404 means the case is unknown or not the caller's.
   */
  async listCaseEvents(caseId: string): Promise<readonly CalendarEvent[]> {
    return this.#listEvents(caseId);
  }

  /** `POST /v1/cases/{caseId}/events` — add a hand-made event to a case. */
  async addCaseEvent(caseId: string, draft: CalendarEventDraft): Promise<CalendarEvent> {
    return this.#addEvent(caseId, draft);
  }

  /**
   * `PUT /v1/cases/{caseId}/events/{id}` — replace a hand-made event whole.
   * A generated deadline answers 400: change the case's dates instead.
   */
  async updateCaseEvent(
    caseId: string,
    eventId: string,
    draft: CalendarEventDraft,
  ): Promise<CalendarEvent> {
    return this.#updateEvent(caseId, eventId, draft);
  }

  /**
   * `PATCH /v1/cases/{caseId}/events/{id}` with `{"dismissed"}` — the one
   * edit a generated deadline admits ("filed with the petition"), and it
   * survives regeneration. Works on a hand-made event too.
   */
  async dismissCaseEvent(
    caseId: string,
    eventId: string,
    dismissed: boolean,
  ): Promise<CalendarEvent> {
    return this.#dismissEvent(caseId, eventId, dismissed);
  }

  /** `DELETE /v1/cases/{caseId}/events/{id}` — a hand-made event only; a generated one is 400. */
  async removeCaseEvent(caseId: string, eventId: string): Promise<void> {
    return this.#removeEvent(caseId, eventId);
  }

  /** `GET /v1/firm/events` — the firm's own, case-less events (office events). */
  async listFirmEvents(): Promise<readonly CalendarEvent[]> {
    return this.#listEvents(null);
  }

  /** `POST /v1/firm/events` */
  async addFirmEvent(draft: CalendarEventDraft): Promise<CalendarEvent> {
    return this.#addEvent(null, draft);
  }

  /** `PUT /v1/firm/events/{id}` */
  async updateFirmEvent(eventId: string, draft: CalendarEventDraft): Promise<CalendarEvent> {
    return this.#updateEvent(null, eventId, draft);
  }

  /** `PATCH /v1/firm/events/{id}` with `{"dismissed"}`. */
  async dismissFirmEvent(eventId: string, dismissed: boolean): Promise<CalendarEvent> {
    return this.#dismissEvent(null, eventId, dismissed);
  }

  /** `DELETE /v1/firm/events/{id}` */
  async removeFirmEvent(eventId: string): Promise<void> {
    return this.#removeEvent(null, eventId);
  }

  /**
   * `GET /v1/calendar?from=&to=[&attendee=][&case_id=]` — every event the
   * caller may see that overlaps the window: the firm's own events plus
   * those on cases the caller can open. The server applies the case access
   * rule; a `caseId` the caller cannot see answers empty, never 404.
   */
  async getCalendar(options: CalendarWindowOptions): Promise<CalendarWindow> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/calendar?${calendarWindowQuery(options).toString()}`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return {
      from: requireString(decoded, 'from'),
      to: requireString(decoded, 'to'),
      events: requireArrayOf(decoded, 'events', 'CalendarEvent', calendarEventFromJson),
    };
  }

  /**
   * `POST /v1/me/calendar-token` — mint (or rotate) the caller's ICS feed
   * token. The token is returned ONCE; `feedUrl` is the absolute address a
   * calendar application subscribes to, and the only way to read it again
   * is to mint a new one, which retires this one.
   */
  async mintCalendarToken(): Promise<CalendarFeedToken> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/me/calendar-token`, {
      method: 'POST',
      headers,
    });
    const decoded = await decodeExpected(response, 201);
    const feedPath = requireString(decoded, 'feedPath');
    return {
      token: requireString(decoded, 'token'),
      feedPath,
      feedUrl: `${this.#baseUrl}${feedPath}`,
    };
  }

  /** `DELETE /v1/me/calendar-token` — revoke the feed; 404 when there is none. */
  async revokeCalendarToken(): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/me/calendar-token`, {
      method: 'DELETE',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /**
   * `GET /v1/cases/{caseId}/status-history` — every lifecycle move of the
   * case, oldest first (issue #355). A 404 is {@link getCase}'s 404.
   */
  async listCaseStatusHistory(caseId: string): Promise<readonly CaseStatusChange[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/status-history`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'history', 'CaseStatusChange', (element) =>
      definedMembers<CaseStatusChange>({
        changedAt: requireString(element, 'changedAt'),
        changedBy: requireString(element, 'changedBy'),
        fromStatus: requireCaseStatus(element, 'fromStatus'),
        toStatus: requireCaseStatus(element, 'toStatus'),
        filingId: optionalString(element, 'filingId'),
      }),
    );
  }

  /**
   * `PUT /v1/cases/{caseId}/archived` — archive the case (`true`) or restore
   * it to the working list (`false`). Idempotent; returns the {@link Case}
   * with {@link Case.archivedAt} set or absent. Any status may be archived.
   */
  async setCaseArchived(caseId: string, archived: boolean): Promise<Case> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/archived`,
      {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived }),
      },
    );
    const decoded = await decodeExpected(response, 200);
    return caseFromJson(decoded);
  }

  /**
   * `DELETE /v1/cases/{caseId}` — soft-delete a case (issue #355): from then
   * on every read answers 404, and nothing is removed. A FIRM ADMIN's act
   * (403 otherwise), and refused with a 409 on a case that has been filed —
   * archive that instead.
   */
  async deleteCase(caseId: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}`, {
      method: 'DELETE',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /**
   * `POST /v1/cases/{caseId}/copy` — open a NEW case from this one's data
   * (issue #355): its debtors, schedules and petition answers, each value's
   * provenance naming the source in `copied_from_case_id`. Returns the new
   * {@link Case} (201), opened at `intake`. A 409 means a client the source
   * names is archived or merged, or its Debtor 1 has no client.
   */
  async copyCase(caseId: string): Promise<Case> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/copy`,
      { method: 'POST', headers },
    );
    const decoded = await decodeExpected(response, 201);
    return caseFromJson(decoded);
  }

  /** `/v1/cases/{caseId}/assignees/{subject}`, each segment encoded once. */
  #assigneeUrl(caseId: string, subject: string): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/assignees/${encodeURIComponent(subject)}`;
  }

  /**
   * `GET /v1/cases/{caseId}/assignees` — who is linked to this case.
   *
   * Subjects, not names: resolve them through {@link listFirmDirectory}.
   * Copying a display name onto an assignment would go stale the moment
   * somebody is renamed.
   *
   * A 404 means the case is unknown, another firm's, *or* one the caller is
   * not linked to — see {@link getCase}.
   */
  async listCaseAssignees(caseId: string): Promise<readonly CaseAssignee[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/assignees`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'assignees', 'CaseAssignee', (element) => ({
      subject: requireString(element, 'subject'),
      assignedAt: requireString(element, 'assignedAt'),
      assignedBy: requireString(element, 'assignedBy'),
    }));
  }

  /**
   * `PUT /v1/cases/{caseId}/assignees/{subject}` — put a colleague on a case.
   *
   * **Idempotent.** Linking somebody already on the matter succeeds, which is
   * why it is a PUT: a client that lost a response can simply repeat it.
   *
   * Needs `cases: add_edit`, not an administrative permission — putting a
   * colleague on a matter is case work. A 404 covers a case the caller cannot
   * reach *and* a subject who is not in their firm, deliberately: telling them
   * apart would be a probe for who works where.
   */
  async assignCase(caseId: string, subject: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#assigneeUrl(caseId, subject), {
      method: 'PUT',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /**
   * `DELETE /v1/cases/{caseId}/assignees/{subject}` — take a colleague off.
   *
   * **A caller can unlink themselves and lose the case they were just
   * editing.** That is the honest consequence of "I am no longer on this
   * matter"; a client should confirm before doing it to the signed-in user.
   *
   * Unlinking the LAST person is allowed — the firm's administrators still
   * reach the case, so it can always be reassigned. 404 when the subject is
   * not on the case.
   */
  async unassignCase(caseId: string, subject: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#assigneeUrl(caseId, subject), {
      method: 'DELETE',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /** `/v1/cases/{caseId}/tasks`, with the id encoded exactly once. */
  #tasksUrl(caseId: string): string {
    return `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/tasks`;
  }

  /** `/v1/cases/{caseId}/tasks/{taskId}`. */
  #taskUrl(caseId: string, taskId: string): string {
    return `${this.#tasksUrl(caseId)}/${encodeURIComponent(taskId)}`;
  }

  /**
   * `POST /v1/cases/{caseId}/tasks` — add one task to a case (issue #356 /
   * 14.4). Only {@link CreateTaskRequest.subject} is required.
   *
   * Throws {@link ApiValidationException} on a 400 — a missing `subject`, or
   * an `assigneeSubject` naming somebody outside the caller's firm (checked
   * against the same roster {@link listFirmUsers} reads). A plain
   * {@link ApiException} (404) when the case is unknown or not the caller's.
   */
  async createTask(caseId: string, request: CreateTaskRequest): Promise<Task> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#tasksUrl(caseId), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(createTaskRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 201);
    return taskFromJson(decoded);
  }

  /**
   * `GET /v1/cases/{caseId}/tasks` — every task of one case, in the order
   * they were added (a schedule's own order, not a worklist's — see
   * {@link listMyTasks} for the one that sorts by due date).
   */
  async listTasks(caseId: string): Promise<readonly Task[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#tasksUrl(caseId), { method: 'GET', headers });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'tasks', 'Task', taskFromJson);
  }

  /** `GET /v1/cases/{caseId}/tasks/{taskId}` — one task. 404 if it, its case, or the case's firm is not the caller's. */
  async getTask(caseId: string, taskId: string): Promise<Task> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#taskUrl(caseId, taskId), {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return taskFromJson(decoded);
  }

  /**
   * `PATCH /v1/cases/{caseId}/tasks/{taskId}` — edit, reassign, complete or
   * reopen a task; see {@link UpdateTaskRequest} for the three-state rule a
   * `null` vs. an omitted key follows.
   *
   * Throws {@link ApiValidationException} on a 400 — an empty request body,
   * or `assigneeSubject` naming somebody outside the caller's firm.
   */
  async updateTask(caseId: string, taskId: string, request: UpdateTaskRequest): Promise<Task> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#taskUrl(caseId, taskId), {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(updateTaskRequestToJson(request)),
    });
    const decoded = await decodeExpected(response, 200);
    return taskFromJson(decoded);
  }

  /** `DELETE /v1/cases/{caseId}/tasks/{taskId}` — remove a task. Answers 204 with no body. */
  async deleteTask(caseId: string, taskId: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#taskUrl(caseId, taskId), {
      method: 'DELETE',
      headers,
    });
    await expectNoContent(response, 204);
  }

  /**
   * `GET /v1/me/tasks` — every task across every case in the caller's firm
   * they can reach, sorted soonest-due-first (undated tasks last).
   *
   * `options.scope` (default `'mine'`) narrows to tasks assigned to the
   * caller; `'firm'` is the dashboard's firm-wide toggle — see
   * {@link ListMyTasksOptions}.
   *
   * **Never leaks a task from a case outside the caller's reach, in either
   * scope** — the server walks the same reachable-case listing `listCases`
   * uses (`api/routes/tasks.py`'s module docstring owns the argument), so
   * this is safe to call before the caller has opened any particular case.
   */
  async listMyTasks(options: ListMyTasksOptions = {}): Promise<readonly Task[]> {
    const headers = await this.#protectedHeaders();
    const query = listMyTasksQuery(options).toString();
    const url = `${this.#baseUrl}/v1/me/tasks${query === '' ? '' : `?${query}`}`;
    const response = await this.#fetch(url, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200);
    return requireArrayOf(decoded, 'tasks', 'Task', taskFromJson);
  }
}

/**
 * True when `error` is the 409 {@link InsolviaApiClient.completeDocument}
 * answers with because the object is not in the bucket — the bytes never
 * arrived.
 *
 * The one failure of that call a caller can act on, and the action is specific:
 * upload again. Retrying the confirm alone will fail identically forever, and
 * the record is still there and still `'pending'` in the meantime.
 *
 * A predicate rather than an exception subclass because 409 means this only on
 * that one endpoint — a `statusCode === 409` on some future route would be a
 * different thing entirely, and a class named for this one would quietly claim
 * it.
 */
export function isUploadIncomplete(error: unknown): boolean {
  return error instanceof ApiException && error.statusCode === 409;
}

// ---------------------------------------------------------------------------
// Decoding internals — module functions rather than methods. Not exported:
// nothing outside this file may depend on them.
// ---------------------------------------------------------------------------

type JsonObject = Record<string, unknown>;

/**
 * The three outcomes of reading a body as a JSON object, kept as a
 * discriminated union so callers have to answer for each — "not JSON at all"
 * and "JSON, but not an object" carry different messages.
 */
type JsonBody =
  | { readonly kind: 'object'; readonly value: JsonObject }
  | { readonly kind: 'not-json' }
  | { readonly kind: 'not-object' };

/** A response whose body was read once, kept raw alongside its parse. */
interface DecodedResponse {
  readonly statusCode: number;
  readonly body: string;
  readonly json: JsonObject;
  /**
   * The dotted path of the object {@link json} sits at within the response
   * body, or `undefined` at the top level. Only {@link malformedField} reads
   * it, so a top-level read's message is unchanged.
   *
   * It exists for debtors, whose fields nest three deep. The API keys its own
   * 400 bodies and its provenance map by exactly these dotted paths, so
   * reporting `residence_address.city` rather than a bare `city` means a
   * decode failure and a server-side complaint name the same thing.
   */
  readonly path?: string | undefined;
}

function parseJsonBody(body: string): JsonBody {
  let decoded: unknown;
  try {
    decoded = JSON.parse(body);
  } catch {
    return { kind: 'not-json' };
  }
  if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
    return { kind: 'not-object' };
  }
  return { kind: 'object', value: decoded as JsonObject };
}

/**
 * Decodes `response` as a JSON object when its status is `expectedStatus`;
 * otherwise maps the failure to a typed exception.
 */
async function decodeExpected(
  response: Response,
  expectedStatus: number,
): Promise<DecodedResponse> {
  return decodeExpectedOneOf(response, [expectedStatus]);
}

/**
 * {@link decodeExpected} for an endpoint with more than one success status —
 * today only `putDebtor`, which is 201 on create and 200 on update.
 *
 * The statuses are ENUMERATED rather than matched as a range. "Any 2xx" would
 * accept a 204 or a 202 that some proxy produced without ever reaching the
 * endpoint, and the failure would then surface as a malformed body rather than
 * as the unexpected status it is.
 */
async function decodeExpectedOneOf(
  response: Response,
  expectedStatuses: readonly number[],
): Promise<DecodedResponse> {
  // Read once, as text: the raw body has to survive onto the exception, and
  // a response body can only be consumed a single time.
  const body = await response.text();
  const statusCode = response.status;
  if (!expectedStatuses.includes(statusCode)) {
    throw errorFor(statusCode, body);
  }
  const parsed = parseJsonBody(body);
  switch (parsed.kind) {
    case 'object':
      return { statusCode, body, json: parsed.value };
    case 'not-json':
      throw new ApiException({
        statusCode,
        body,
        message: 'response body was not valid JSON',
      });
    case 'not-object':
      throw new ApiException({
        statusCode,
        body,
        message: 'response body was not a JSON object',
      });
  }
}

/**
 * The 204 counterpart of {@link decodeExpected}: checks the status and reads
 * the body, but never parses it.
 *
 * A separate function rather than a flag on `decodeExpected`, because that one
 * assumes a JSON object and would reject a 204's empty body as "not valid
 * JSON" — turning a successful delete into an exception. The body is still
 * read: it is what a failure's exception has to carry, and leaving a response
 * stream unconsumed is a leak on some runtimes. On success it is discarded
 * without a glance, so a proxy that puts something in a 204 cannot fail the
 * call.
 */
async function expectNoContent(response: Response, expectedStatus: number): Promise<void> {
  const body = await response.text();
  if (response.status !== expectedStatus) {
    throw errorFor(response.status, body);
  }
}

/**
 * Maps a non-success response to the most specific exception available:
 * 401 → {@link ApiUnauthorizedException}, `{"error": ..., "fields": {...}}` →
 * {@link ApiValidationException}, anything else (including unparseable
 * bodies) → {@link ApiException}.
 *
 * **Status beats body shape.** The 401 check comes first deliberately: if a
 * 401 body ever grew a `fields` object, matching on the body would hand the
 * app an `ApiValidationException` and it would render field errors under a
 * form instead of refreshing the session or sending the user to sign-in. The
 * status code is the API's statement about *why* the call failed, and it is
 * the one an unauthenticated caller must act on. The 400 path is unaffected:
 * {@link ApiValidationException} still wins there, as its tests pin.
 */
function errorFor(statusCode: number, body: string): ApiException {
  const parsed = parseJsonBody(body);
  if (statusCode === 401) {
    return new ApiUnauthorizedException({
      statusCode,
      body,
      source: 'server',
      message: parsed.kind === 'object' ? envelopeMessage(parsed.value) : undefined,
    });
  }
  if (
    statusCode === 403 &&
    parsed.kind === 'object' &&
    parsed.value.error === 'ReauthenticationRequired'
  ) {
    // Status AND code: a 403 is otherwise a missing permission, and only this
    // one has a remedy the app can start itself (a fresh sign-in).
    return new ApiReauthenticationRequiredException({
      statusCode,
      body,
      message: envelopeMessage(parsed.value),
    });
  }
  if (parsed.kind === 'object') {
    const fields = parsed.value.fields;
    if (typeof fields === 'object' && fields !== null && !Array.isArray(fields)) {
      return new ApiValidationException({
        statusCode,
        body,
        fields: toStringMap(fields as JsonObject),
      });
    }
    const message = envelopeMessage(parsed.value);
    if (message !== undefined) {
      return new ApiException({ statusCode, body, message });
    }
  }
  return new ApiException({ statusCode, body });
}

/**
 * Renders the API's `{"error", "message"}` envelope (app_factory's error
 * handlers) as a summary line, or `undefined` when the body is not one —
 * in which case the exception keeps its own default message.
 */
function envelopeMessage(json: JsonObject): string | undefined {
  const error = json.error;
  if (typeof error !== 'string') {
    return undefined;
  }
  const message = json.message;
  return typeof message === 'string' ? `${error}: ${message}` : error;
}

/** Per-field messages verbatim; a non-string value is stringified, not dropped. */
function toStringMap(source: JsonObject): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    result[key] = typeof value === 'string' ? value : String(value);
  }
  return result;
}

/**
 * Reads a required string field, failing loudly rather than handing back an
 * `undefined` typed as `string` — the trap a bare cast would set here, since
 * a TypeScript cast is erased and checks nothing at runtime.
 */
function requireString(response: DecodedResponse, key: string): string {
  const value = response.json[key];
  if (typeof value !== 'string') {
    throw malformedField(response, key, 'string');
  }
  return value;
}

/**
 * Like {@link requireString}, but the API is allowed to send JSON `null` —
 * which stays `null` rather than becoming `undefined`, so the model keeps
 * mirroring the wire. A *missing* key is still a contract violation.
 */
function requireNullableString(response: DecodedResponse, key: string): string | null {
  const value = response.json[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw malformedField(response, key, 'string-or-null');
  }
  return value;
}

/** A nullable JSON number. `NaN`/`Infinity` cannot appear in JSON. */
function requireNullableNumber(response: DecodedResponse, key: string): number | null {
  const value = response.json[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'number') {
    throw malformedField(response, key, 'number-or-null');
  }
  return value;
}

/** An array whose every element must be a string — checked, not cast. */
function requireStringArray(response: DecodedResponse, key: string): readonly string[] {
  const value = response.json[key];
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw malformedField(response, key, 'string[]');
  }
  return value as readonly string[];
}

/**
 * The one place a "the API sent something else" failure is built, so every
 * reader reports it the same way. The field *name* appears in the message;
 * the field value never does — one of these readers will one day sit over a
 * token or a case field, and a message is a thing that gets logged.
 */
function malformedField(response: DecodedResponse, key: string, expected: string): ApiException {
  const path = response.path === undefined ? key : `${response.path}.${key}`;
  return new ApiException({
    statusCode: response.statusCode,
    body: response.body,
    message: `response body was missing the ${expected} field "${path}"`,
  });
}

/**
 * Like {@link requireString}, but the field is allowed to be **absent**
 * entirely, in which case the result is `undefined` — never `null`. Used for
 * {@link ListCasesResult.nextCursor}, which the API omits rather than nulling
 * on the last page.
 */
function optionalString(response: DecodedResponse, key: string): string | undefined {
  const value = response.json[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw malformedField(response, key, 'string');
  }
  return value;
}

/**
 * An optional flat string-to-string map (the pin maps: `formRevisions`) —
 * `undefined` when absent, checked per entry rather than cast when present.
 */
function optionalStringRecord(
  response: DecodedResponse,
  key: string,
): Readonly<Record<string, string>> | undefined {
  const value = response.json[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw malformedField(response, key, 'Record<string, string>');
  }
  const record: Record<string, string> = {};
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (typeof entryValue !== 'string') {
      throw malformedField(response, `${key}.${entryKey}`, 'string');
    }
    record[entryKey] = entryValue;
  }
  return record;
}

/** A required field that must be one of the four valid case chapters. */
function requireCaseChapter(response: DecodedResponse, key: string): CaseChapter {
  const value = response.json[key];
  if (value === 7 || value === 11 || value === 12 || value === 13) {
    return value;
  }
  throw malformedField(response, key, 'one of 7 | 11 | 12 | 13');
}

/** A required field that must be one of {@link CASE_STATUSES}. */
function requireCaseStatus(response: DecodedResponse, key: string): CaseStatus {
  return requireChoice(response, key, CASE_STATUSES);
}

function requireQuestionnaireSectionId(
  response: DecodedResponse,
  key: string,
): QuestionnaireSectionId {
  return requireChoice(response, key, QUESTIONNAIRE_SECTION_IDS);
}

/** The staff view of the questionnaire config — every section. */
function firmQuestionnaireFromJson(response: DecodedResponse): FirmQuestionnaire {
  return {
    isDefault: requireBoolean(response, 'isDefault'),
    updatedAt: requireNullableString(response, 'updatedAt'),
    updatedBy: requireNullableString(response, 'updatedBy'),
    sections: requireArrayOf(
      response,
      'sections',
      'FirmQuestionnaireSection',
      (section): FirmQuestionnaireSection => ({
        id: requireQuestionnaireSectionId(section, 'id'),
        title: requireString(section, 'title'),
        covers: requireString(section, 'covers'),
        switchable: requireBoolean(section, 'switchable'),
        enabled: requireBoolean(section, 'enabled'),
        instructions: requireNullableString(section, 'instructions'),
        defaultInstructions: requireString(section, 'defaultInstructions'),
      }),
    ),
  };
}

function requireExemptionSet(response: DecodedResponse, key: string): ExemptionSet {
  const value = response.json[key];
  if (value === 'state_and_federal_nonbankruptcy' || value === 'federal') {
    return value;
  }
  throw malformedField(response, key, 'one of "state_and_federal_nonbankruptcy" | "federal"');
}

/** {@link requireExemptionSet}, but absent is allowed — the pre-election case. */
function optionalExemptionSet(response: DecodedResponse, key: string): ExemptionSet | undefined {
  return response.json[key] === undefined ? undefined : requireExemptionSet(response, key);
}

/** {@link requireExemptionSet}, but JSON `null` is allowed and stays `null`. */
function requireNullableExemptionSet(response: DecodedResponse, key: string): ExemptionSet | null {
  return response.json[key] === null ? null : requireExemptionSet(response, key);
}

/**
 * Decodes a {@link Case} from a response body: `{"id", "chapter", "district",
 * "status", "createdAt", "updatedAt"}`. Shared by every `/v1/cases` endpoint
 * that returns a single case, and by {@link requireCaseArray} for the list
 * endpoint's page of cases.
 */
function caseFromJson(response: DecodedResponse): Case {
  // The pins are absent (never null) until packet assembly writes them —
  // mirroring `case_json` in core/cases.py — so both stay optional here.
  const formRevisions = optionalStringRecord(response, 'formRevisions');
  const constantsSetId = optionalString(response, 'constantsSetId');
  // Likewise absent until the 106C election is made (issue #346).
  const exemptionSet = optionalExemptionSet(response, 'exemptionSet');
  // The deadline anchors (issue 14.6 / #358): absent until recorded.
  const filedAt = optionalString(response, 'filedAt');
  const meeting341At = optionalString(response, 'meeting341At');
  // The registry reference is absent — never null — on a case written before
  // the court registry existed (issue #360); `district` is always there.
  const court = optionalString(response, 'court');
  const division = optionalString(response, 'division');
  return {
    id: requireString(response, 'id'),
    createdBy: requireString(response, 'createdBy'),
    chapter: requireCaseChapter(response, 'chapter'),
    district: requireString(response, 'district'),
    ...(court === undefined ? {} : { court }),
    ...(division === undefined ? {} : { division }),
    status: requireCaseStatus(response, 'status'),
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
    ...(formRevisions === undefined ? {} : { formRevisions }),
    ...(constantsSetId === undefined ? {} : { constantsSetId }),
    ...(exemptionSet === undefined ? {} : { exemptionSet }),
    ...(filedAt === undefined ? {} : { filedAt }),
    ...(meeting341At === undefined ? {} : { meeting341At }),
    // The lifecycle (issue #355): each absent until set.
    ...definedMembers<Partial<Case>>({
      caseNumber: optionalString(response, 'caseNumber'),
      judge: optionalString(response, 'judge'),
      trustee: optionalString(response, 'trustee'),
      officeFileNumber: optionalString(response, 'officeFileNumber'),
      archivedAt: optionalString(response, 'archivedAt'),
      archivedBy: optionalString(response, 'archivedBy'),
    }),
  };
}

function calendarEventFromJson(response: DecodedResponse): CalendarEvent {
  return {
    id: requireString(response, 'id'),
    case_id: optionalString(response, 'case_id'),
    title: requireString(response, 'title'),
    description: optionalString(response, 'description'),
    start: requireString(response, 'start'),
    end: requireString(response, 'end'),
    all_day: requireBoolean(response, 'all_day'),
    location: optionalString(response, 'location'),
    attendees: requireStringArray(response, 'attendees'),
    generated: requireBoolean(response, 'generated'),
    rule_id: optionalString(response, 'rule_id'),
    rule_citation: optionalString(response, 'rule_citation'),
    dismissed: requireBoolean(response, 'dismissed'),
    created_by: requireString(response, 'created_by'),
    created_at: requireString(response, 'created_at'),
    updated_at: requireString(response, 'updated_at'),
  };
}

/** A required field that must be a registered job kind. */
function requireJobKind(response: DecodedResponse, key: string): JobKind {
  const value = response.json[key];
  if (
    value === 'echo' ||
    value === 'packet_assembly' ||
    value === 'petition_review' ||
    value === 'document_extraction'
  ) {
    return value;
  }
  throw malformedField(
    response,
    key,
    "one of 'echo' | 'packet_assembly' | 'petition_review' | 'document_extraction'",
  );
}

/** A required field that must be one of the four job statuses. */
function requireJobStatus(response: DecodedResponse, key: string): JobStatus {
  const value = response.json[key];
  if (value === 'queued' || value === 'running' || value === 'succeeded' || value === 'failed') {
    return value;
  }
  throw malformedField(response, key, 'one of "queued" | "running" | "succeeded" | "failed"');
}

/**
 * Decodes an {@link OutputOptions} from a nested `options` object — issue
 * 13.11's wire shape (`output_options_json`), every field required except
 * `forms` (absent, never an empty array, when every filed form was included).
 */
function outputOptionsFromJson(response: DecodedResponse): OutputOptions {
  return definedMembers<OutputOptions>({
    draftWatermark: requireBoolean(response, 'draftWatermark'),
    printDate: requireBoolean(response, 'printDate'),
    signaturePages: requireChoice(response, 'signaturePages', SIGNATURE_PAGES_MODES),
    signElectronically: requireBoolean(response, 'signElectronically'),
    amendedOnly: requireBoolean(response, 'amendedOnly'),
    forms: optionalStringArray(response, 'forms'),
  });
}

/**
 * Decodes a {@link Job} from a response body. Shared by both
 * `/v1/cases/{caseId}/jobs` endpoints. `failure` and `result` are absent
 * unless set (never `null`) — mirroring `job_json` in
 * services/api/src/insolvia_api/core/jobs.py — so both stay optional here;
 * `options` (issue 13.11) is likewise absent except on the options-scoped
 * kinds (`packet_assembly`).
 */
function jobFromJson(response: DecodedResponse): Job {
  let failure: JobFailure | undefined;
  if (response.json.failure !== undefined) {
    const child = childObject(response, 'failure');
    failure = {
      category: requireString(child, 'category'),
      message: requireString(child, 'message'),
    };
  }
  let result: Readonly<Record<string, unknown>> | undefined;
  if (response.json.result !== undefined) {
    result = childObject(response, 'result').json;
  }
  const documentId = optionalString(response, 'documentId');
  const options = optionalObject(response, 'options');
  const job: Job = {
    id: requireString(response, 'id'),
    kind: requireJobKind(response, 'kind'),
    status: requireJobStatus(response, 'status'),
    createdBy: requireString(response, 'createdBy'),
    attempts: requireNumber(response, 'attempts'),
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
    ...(documentId === undefined ? {} : { documentId }),
    ...(options === undefined ? {} : { options: outputOptionsFromJson(options) }),
    ...(failure === undefined ? {} : { failure }),
    ...(result === undefined ? {} : { result }),
  };
  return job;
}

const CANDIDATE_STATUSES: readonly CandidateStatus[] = [
  'pending',
  'accepted',
  'corrected',
  'rejected',
  'withdrawn',
];

function requireCandidateStatus(response: DecodedResponse, key: string): CandidateStatus {
  const value = response.json[key];
  if (typeof value !== 'string' || !(CANDIDATE_STATUSES as readonly string[]).includes(value)) {
    throw malformedField(response, key, 'CandidateStatus');
  }
  return value as CandidateStatus;
}

function candidateOriginFromJson(response: DecodedResponse): CandidateOrigin {
  const channel = requireString(response, 'channel');
  if (channel !== 'extraction' && channel !== 'mcp' && channel !== 'client') {
    throw malformedField(response, 'channel', "'extraction' | 'mcp' | 'client'");
  }
  return {
    channel,
    clientId: requireString(response, 'clientId'),
    subject: requireString(response, 'subject'),
  };
}

/** Decodes one {@link ExtractionCandidate} from `candidate_json`'s shape. */
function candidateFromJson(response: DecodedResponse): ExtractionCandidate {
  const documentId = optionalString(response, 'documentId');
  const note = optionalString(response, 'note');
  const confirmedBy = optionalString(response, 'confirmedBy');
  const confirmedAt = optionalString(response, 'confirmedAt');
  const resultingRecordId = optionalString(response, 'resultingRecordId');
  let confidence: number | undefined;
  if (response.json.confidence !== undefined) {
    const value = response.json.confidence;
    if (typeof value !== 'number') {
      throw malformedField(response, 'confidence', 'number');
    }
    confidence = value;
  }
  // The locator is the provenance vocabulary's shape ({document_id, page});
  // only the page is surfaced — the document id already rides `documentId`.
  let locatorPage: number | undefined;
  if (response.json.locator !== undefined) {
    const page = childObject(response, 'locator').json.page;
    if (page !== undefined) {
      if (typeof page !== 'number') {
        throw malformedField(response, 'locator', '{ page?: number }');
      }
      locatorPage = page;
    }
  }
  let correctedPayload: Readonly<Record<string, unknown>> | undefined;
  if (response.json.correctedPayload !== undefined) {
    correctedPayload = childObject(response, 'correctedPayload').json;
  }
  // A client's portal answer (ADR 0023 PR 4) names its question and who
  // the firm says gave it.
  const question =
    response.json.question === undefined
      ? undefined
      : candidateQuestionFromJson(childObject(response, 'question'));
  const client =
    response.json.client === undefined
      ? undefined
      : { displayName: requireString(childObject(response, 'client'), 'displayName') };
  return {
    ...(question === undefined ? {} : { question }),
    ...(client === undefined ? {} : { client }),
    id: requireString(response, 'id'),
    entityType: requireString(response, 'entityType'),
    status: requireCandidateStatus(response, 'status'),
    payload: childObject(response, 'payload').json,
    origin: candidateOriginFromJson(childObject(response, 'origin')),
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
    ...(documentId === undefined ? {} : { documentId }),
    ...(confidence === undefined ? {} : { confidence }),
    ...(locatorPage === undefined ? {} : { locatorPage }),
    ...(note === undefined ? {} : { note }),
    ...(confirmedBy === undefined ? {} : { confirmedBy }),
    ...(confirmedAt === undefined ? {} : { confirmedAt }),
    ...(correctedPayload === undefined ? {} : { correctedPayload }),
    ...(resultingRecordId === undefined ? {} : { resultingRecordId }),
  };
}

/** {@link requireCaseArray} for candidates — per-element, checked, not cast. */
function requireCandidateArray(
  response: DecodedResponse,
  key: string,
): readonly ExtractionCandidate[] {
  const value = response.json[key];
  if (!Array.isArray(value)) {
    throw malformedField(response, key, 'ExtractionCandidate[]');
  }
  return value.map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, `${key}[${index}]`, 'object');
    }
    return candidateFromJson({
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
    });
  });
}

/**
 * An array field whose every element must decode as a {@link Case} — checked
 * per-element, not cast. Each element borrows the parent response's
 * `statusCode`/`body` so a malformed-element exception still carries the raw
 * page body for diagnostics.
 */
function requireCaseArray(response: DecodedResponse, key: string): readonly Case[] {
  const value = response.json[key];
  if (!Array.isArray(value)) {
    throw malformedField(response, key, 'Case[]');
  }
  return value.map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, `${key}[${index}]`, 'object');
    }
    return caseFromJson({
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
    });
  });
}

/** A required whole-number field. `NaN`/`Infinity` cannot appear in JSON. */
function requireNumber(response: DecodedResponse, key: string): number {
  const value = response.json[key];
  if (typeof value !== 'number') {
    throw malformedField(response, key, 'number');
  }
  return value;
}

/**
 * A nested JSON object, returned as a {@link DecodedResponse} of its own so
 * every reader above works against it unchanged. It borrows the parent's
 * `statusCode`/`body`, so a failure inside still reports the whole response —
 * the same trick {@link requireCaseArray} uses per element.
 */
function childObject(response: DecodedResponse, key: string): DecodedResponse {
  const value = response.json[key];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw malformedField(response, key, 'object');
  }
  return {
    statusCode: response.statusCode,
    body: response.body,
    json: value as JsonObject,
  };
}

/**
 * A field holding an object of string-to-string, with **no assumption about
 * which keys are in it** — the shape {@link DocumentUpload.headers} needs.
 *
 * Every value is checked rather than cast: an unchecked map would let a
 * non-string through as a header value, and `String(undefined)` in an HTTP
 * header is the kind of failure that surfaces as an unexplained 403 from S3
 * rather than as a decode error here.
 */
function requireStringRecord(
  response: DecodedResponse,
  key: string,
): Readonly<Record<string, string>> {
  const value = response.json[key];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw malformedField(response, key, 'object');
  }
  const result: Record<string, string> = {};
  for (const [name, item] of Object.entries(value as JsonObject)) {
    if (typeof item !== 'string') {
      throw malformedField(response, `${key}.${name}`, 'string');
    }
    result[name] = item;
  }
  return result;
}

/**
 * A required field that must be one of the two valid document statuses.
 *
 * Checked against the runtime {@link DOCUMENT_STATUSES} array the
 * {@link DocumentStatus} type is derived from, so the check and the type
 * cannot disagree. Strict, unlike this decoder's treatment of `kind` and
 * `contentType`: {@link Document} explains why this one field earns it.
 */
function requireDocumentStatus(response: DecodedResponse, key: string): DocumentStatus {
  const value = response.json[key];
  if (typeof value === 'string' && (DOCUMENT_STATUSES as readonly string[]).includes(value)) {
    return value as DocumentStatus;
  }
  throw malformedField(
    response,
    key,
    `one of ${DOCUMENT_STATUSES.map((status) => `"${status}"`).join(' | ')}`,
  );
}

/**
 * Decodes a {@link Document} from `document_json`'s eight fields. Shared by
 * the create, complete and list endpoints.
 */
function documentFromJson(response: DecodedResponse): Document {
  return {
    id: requireString(response, 'id'),
    caseId: requireString(response, 'caseId'),
    kind: requireString(response, 'kind'),
    fileName: requireString(response, 'fileName'),
    contentType: requireString(response, 'contentType'),
    byteSize: requireNumber(response, 'byteSize'),
    uploadedAt: requireString(response, 'uploadedAt'),
    status: requireDocumentStatus(response, 'status'),
    channel: requireChoice(response, 'channel', DOCUMENT_CHANNELS),
    requestId: requireNullableString(response, 'requestId'),
  };
}

/** Decodes the `upload` block of a create response. */
function uploadFromJson(response: DecodedResponse): DocumentUpload {
  return {
    url: requireString(response, 'url'),
    method: requireString(response, 'method'),
    headers: requireStringRecord(response, 'headers'),
    expiresAt: requireString(response, 'expiresAt'),
  };
}

/** `documents.portal_document_json` — a client's own upload, no case id. */
function portalUploadFromJson(response: DecodedResponse): PortalUpload {
  return {
    id: requireString(response, 'id'),
    requestId: requireNullableString(response, 'requestId'),
    fileName: requireString(response, 'fileName'),
    contentType: requireString(response, 'contentType'),
    byteSize: requireNumber(response, 'byteSize'),
    uploadedAt: requireString(response, 'uploadedAt'),
    status: requireDocumentStatus(response, 'status'),
  };
}

function checklistItemFromJson(response: DecodedResponse): ChecklistItem {
  return {
    title: requireString(response, 'title'),
    kind: requireString(response, 'kind'),
    description: requireNullableString(response, 'description'),
  };
}

/** `document_requests.checklist_json`. */
function firmDocumentChecklistFromJson(response: DecodedResponse): FirmDocumentChecklist {
  return {
    isDefault: requireBoolean(response, 'isDefault'),
    updatedAt: requireNullableString(response, 'updatedAt'),
    updatedBy: requireNullableString(response, 'updatedBy'),
    items: requireArrayOf(response, 'items', 'ChecklistItem', checklistItemFromJson),
    defaultItems: requireArrayOf(response, 'defaultItems', 'ChecklistItem', checklistItemFromJson),
  };
}

/** `document_requests.request_json`. */
function documentRequestFromJson(response: DecodedResponse): DocumentRequest {
  return {
    id: requireString(response, 'id'),
    caseId: requireString(response, 'caseId'),
    title: requireString(response, 'title'),
    kind: requireString(response, 'kind'),
    description: requireNullableString(response, 'description'),
    status: requireChoice(response, 'status', DOCUMENT_REQUEST_STATUSES),
    documentIds: requireStringArray(response, 'documentIds'),
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
    receivedAt: requireNullableString(response, 'receivedAt'),
  };
}

function documentRequestProgressFromJson(response: DecodedResponse): DocumentRequestProgress {
  return {
    total: requireNumber(response, 'total'),
    received: requireNumber(response, 'received'),
    outstanding: requireNumber(response, 'outstanding'),
    waived: requireNumber(response, 'waived'),
  };
}

/** `document_requests.requests_json` — the requests and their progress. */
function caseDocumentRequestsFromJson(response: DecodedResponse): CaseDocumentRequests {
  return {
    requests: requireArrayOf(response, 'requests', 'DocumentRequest', documentRequestFromJson),
    progress: documentRequestProgressFromJson(childObject(response, 'progress')),
  };
}

/**
 * Decodes a {@link Task} — `schemas/tasks.Task`'s exact shape. The optional string
 * members are absent, never null, exactly when unset on the record; `done`
 * and `overdue` are always present.
 */
function taskFromJson(response: DecodedResponse): Task {
  return definedMembers<Task>({
    id: requireString(response, 'id'),
    caseId: requireString(response, 'caseId'),
    subject: requireString(response, 'subject'),
    description: optionalString(response, 'description'),
    dueDate: optionalString(response, 'dueDate'),
    assigneeSubject: optionalString(response, 'assigneeSubject'),
    formSeries: optionalString(response, 'formSeries'),
    done: requireBoolean(response, 'done'),
    overdue: requireBoolean(response, 'overdue'),
    completedAt: optionalString(response, 'completedAt'),
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
    createdBy: requireString(response, 'createdBy'),
  });
}

/** {@link requireCaseArray} for documents — per-element, checked, not cast. */
function requireDocumentArray(response: DecodedResponse, key: string): readonly Document[] {
  const value = response.json[key];
  if (!Array.isArray(value)) {
    throw malformedField(response, key, 'Document[]');
  }
  return value.map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, `${key}[${index}]`, 'object');
    }
    return documentFromJson({
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
    });
  });
}

/**
 * Decodes a {@link Packet} from a response body — `packet_json` in
 * services/api/src/insolvia_api/core/packets.py, every field required.
 */
function packetFromJson(response: DecodedResponse): Packet {
  return {
    id: requireString(response, 'id'),
    caseId: requireString(response, 'caseId'),
    jobId: requireString(response, 'jobId'),
    fileName: requireString(response, 'fileName'),
    contentType: requireString(response, 'contentType'),
    byteSize: requireNumber(response, 'byteSize'),
    sha256: requireString(response, 'sha256'),
    formRevisions: requireStringRecord(response, 'formRevisions'),
    constantsSetId: requireString(response, 'constantsSetId'),
    creditorCount: requireNumber(response, 'creditorCount'),
    createdBy: requireString(response, 'createdBy'),
    createdAt: requireString(response, 'createdAt'),
    options: outputOptionsFromJson(childObject(response, 'options')),
  };
}

/**
 * Decodes a {@link FormMetric} — `form_metric_json`'s exact shape, every
 * field required (the server omits the whole member rather than sending a
 * partial one — see {@link caseFormFromJson}).
 */
function formMetricFromJson(response: DecodedResponse): FormMetric {
  const kind = requireString(response, 'kind');
  if (kind !== 'count' && kind !== 'total') {
    throw malformedField(response, 'kind', "'count' | 'total'");
  }
  return { kind, value: requireString(response, 'value') };
}

/**
 * Decodes a {@link CaseForm} — one row of `GET /v1/cases/{caseId}/forms`.
 * `metric` is absent, never null, for a form the hub defines no metric for.
 */
function caseFormFromJson(response: DecodedResponse): CaseForm {
  const metric = optionalObject(response, 'metric');
  return definedMembers<CaseForm>({
    series: requireString(response, 'series'),
    form: requireString(response, 'form'),
    title: requireString(response, 'title'),
    officialNumber: requireString(response, 'officialNumber'),
    metric: metric === undefined ? undefined : formMetricFromJson(metric),
    problems: requireArrayOf(response, 'problems', 'CaseProblem', caseProblemFromJson),
    openTaskCount: requireNumber(response, 'openTaskCount'),
  });
}

function requireOneOf<const T extends string>(
  response: DecodedResponse,
  key: string,
  allowed: readonly T[],
): T {
  const value = requireString(response, key);
  if (!(allowed as readonly string[]).includes(value)) {
    throw malformedField(response, key, allowed.map((a) => `'${a}'`).join(' | '));
  }
  return value as T;
}

const FILING_SET_BASES: readonly FilingSetBasis[] = ['court', 'court_unverified', 'default'];

function filingSetCheckFromJson(response: DecodedResponse): FilingSetCheck {
  return {
    check: requireOneOf(response, 'check', ['size', 'text_layer', 'page_size']),
    outcome: requireOneOf(response, 'outcome', ['pass', 'fail', 'warn', 'unmeasured']),
    message: requireString(response, 'message'),
  };
}

function filingDocumentFromJson(response: DecodedResponse): FilingDocument {
  return definedMembers<FilingDocument>({
    key: requireString(response, 'key'),
    title: requireString(response, 'title'),
    fileName: requireString(response, 'fileName'),
    source: requireOneOf(response, 'source', ['packet', 'outside']),
    handling: requireOneOf(response, 'handling', ['file', 'own_event', 'restricted', 'not_filed']),
    checks: requireArrayOf(response, 'checks', 'FilingSetCheck', filingSetCheckFromJson),
    note: optionalString(response, 'note'),
  });
}

function filingChecklistItemFromJson(response: DecodedResponse): FilingChecklistItem {
  return definedMembers<FilingChecklistItem>({
    id: requireString(response, 'id'),
    status: requireOneOf(response, 'status', ['ready', 'missing', 'action', 'confirm']),
    title: requireString(response, 'title'),
    detail: requireString(response, 'detail'),
    link: optionalString(response, 'link'),
  });
}

/**
 * Decodes a {@link FilingSet} — `filing_set_json` in
 * services/api api/routes/filing_set.py: `court`, `court.divisionName` and
 * `packet` absent, never null, when there is none.
 */
function filingSetFromJson(response: DecodedResponse): FilingSet {
  const court = optionalObject(response, 'court');
  const packet = optionalObject(response, 'packet');
  return definedMembers<FilingSet>({
    court:
      court === undefined
        ? undefined
        : definedMembers<NonNullable<FilingSet['court']>>({
            code: requireString(court, 'code'),
            name: requireString(court, 'name'),
            divisionName: optionalString(court, 'divisionName'),
          }),
    registryRelease: requireString(response, 'registryRelease'),
    filingMethod: requireOneOf(response, 'filingMethod', ['hand_off']),
    packet:
      packet === undefined
        ? undefined
        : { id: requireString(packet, 'id'), createdAt: requireString(packet, 'createdAt') },
    orderBasis: requireOneOf(response, 'orderBasis', FILING_SET_BASES),
    namesBasis: requireOneOf(response, 'namesBasis', FILING_SET_BASES),
    maxBytes: requireNumber(response, 'maxBytes'),
    maxBytesBasis: requireOneOf(response, 'maxBytesBasis', FILING_SET_BASES),
    documents: requireArrayOf(response, 'documents', 'FilingDocument', filingDocumentFromJson),
    checklist: requireArrayOf(
      response,
      'checklist',
      'FilingChecklistItem',
      filingChecklistItemFromJson,
    ),
  });
}

function filingApprovalDocumentFromJson(response: DecodedResponse): FilingApprovalDocument {
  const file = optionalObject(response, 'file');
  return definedMembers<FilingApprovalDocument>({
    position: requireNumber(response, 'position'),
    key: requireString(response, 'key'),
    title: requireString(response, 'title'),
    fileName: requireString(response, 'fileName'),
    source: requireOneOf(response, 'source', ['packet', 'outside']),
    handling: requireOneOf(response, 'handling', ['file', 'own_event', 'restricted', 'not_filed']),
    file:
      file === undefined
        ? undefined
        : definedMembers<NonNullable<FilingApprovalDocument['file']>>({
            byteSize: requireNumber(file, 'byteSize'),
            pageCount: optionalNumber(file, 'pageCount'),
            sha256: optionalString(file, 'sha256'),
          }),
    note: optionalString(response, 'note'),
  });
}

function filingApprovalBasisFromJson(response: DecodedResponse): FilingApprovalBasis {
  const court = optionalObject(response, 'court');
  const packet = optionalObject(response, 'packet');
  const fee = requireObject(response, 'fee');
  return definedMembers<FilingApprovalBasis>({
    scheme: requireString(response, 'scheme'),
    digest: requireString(response, 'digest'),
    ready: requireBoolean(response, 'ready'),
    blockers: requireStringArray(response, 'blockers'),
    court:
      court === undefined
        ? undefined
        : definedMembers<NonNullable<FilingApprovalBasis['court']>>({
            code: requireString(court, 'code'),
            name: requireString(court, 'name'),
            divisionName: optionalString(court, 'divisionName'),
          }),
    registryRelease: requireString(response, 'registryRelease'),
    packet:
      packet === undefined
        ? undefined
        : {
            id: requireString(packet, 'id'),
            createdAt: requireString(packet, 'createdAt'),
            sha256: requireString(packet, 'sha256'),
            byteSize: requireNumber(packet, 'byteSize'),
          },
    documents: requireArrayOf(
      response,
      'documents',
      'FilingApprovalDocument',
      filingApprovalDocumentFromJson,
    ),
    checklist: requireArrayOf(
      response,
      'checklist',
      'FilingChecklistItem',
      filingChecklistItemFromJson,
    ),
    fee: definedMembers<FilingApprovalBasis['fee']>({
      handling: requireOneOf(fee, 'handling', ['hand_back_at_payment']),
      verified: requireBoolean(fee, 'verified'),
      detail: requireString(fee, 'detail'),
      deadline: optionalString(fee, 'deadline'),
    }),
    signInMaxAgeSeconds: requireNumber(response, 'signInMaxAgeSeconds'),
    approvalTtlSeconds: requireNumber(response, 'approvalTtlSeconds'),
  });
}

function filingApprovalFromJson(response: DecodedResponse): FilingApproval {
  const voidReason = optionalString(response, 'voidReason');
  return definedMembers<FilingApproval>({
    id: requireString(response, 'id'),
    filingId: requireString(response, 'filingId'),
    status: requireOneOf(response, 'status', ['pending', 'consumed', 'voided', 'expired']),
    digest: requireString(response, 'digest'),
    approvedBy: requireString(response, 'approvedBy'),
    approvedAt: requireString(response, 'approvedAt'),
    expiresAt: requireString(response, 'expiresAt'),
    credentialId: requireString(response, 'credentialId'),
    court: requireString(response, 'court'),
    division: requireString(response, 'division'),
    packetId: requireString(response, 'packetId'),
    consumedAt: optionalString(response, 'consumedAt'),
    voidedAt: optionalString(response, 'voidedAt'),
    voidReason:
      voidReason === undefined
        ? undefined
        : requireOneOf(response, 'voidReason', [
            'changed',
            'superseded',
            'cancelled',
            'enqueue_failed',
          ]),
  });
}

/**
 * Decodes a {@link FilingApprovalView} — `_view` in services/api
 * api/routes/filing_approval.py: `approval` absent, never null, when the
 * case has none.
 */
function filingApprovalViewFromJson(response: DecodedResponse): FilingApprovalView {
  const approval = optionalObject(response, 'approval');
  const filing = optionalObject(response, 'filing');
  return definedMembers<FilingApprovalView>({
    basis: filingApprovalBasisFromJson(requireObject(response, 'basis')),
    approval: approval === undefined ? undefined : filingApprovalFromJson(approval),
    filing: filing === undefined ? undefined : filingRecordFromJson(filing),
  });
}

const FILING_STATES = [
  'claimed',
  'signed_in',
  'uploading',
  'at_final_submit',
  'submitted',
  'filed',
  'handed_back',
  'outcome_unknown',
] as const;

/** Decodes a {@link FilingRecord} — `insolvia_core.filings.filing_json`. */
function filingRecordFromJson(response: DecodedResponse): FilingRecord {
  const handBack = optionalObject(response, 'handBack');
  const confirmation = optionalObject(response, 'confirmation');
  const resolution = optionalObject(response, 'resolution');
  return definedMembers<FilingRecord>({
    filingId: requireString(response, 'filingId'),
    approvalId: requireString(response, 'approvalId'),
    attorneyId: requireString(response, 'attorneyId'),
    state: requireOneOf(response, 'state', FILING_STATES),
    court: requireString(response, 'court'),
    claimedAt: requireString(response, 'claimedAt'),
    updatedAt: requireString(response, 'updatedAt'),
    history: requireArrayOf(response, 'history', 'FilingStep', (step) => ({
      state: requireOneOf(step, 'state', FILING_STATES),
      at: requireString(step, 'at'),
    })),
    resolvable: requireBoolean(response, 'resolvable'),
    driver: optionalString(response, 'driver'),
    handBack:
      handBack === undefined
        ? undefined
        : definedMembers<FilingHandBack>({
            reason: requireString(handBack, 'reason'),
            stage: requireString(handBack, 'stage'),
            title: requireString(handBack, 'title'),
            action: requireString(handBack, 'action'),
            courtSaid: optionalString(handBack, 'courtSaid'),
            link: requireString(handBack, 'link'),
          }),
    unknownReason: optionalString(response, 'unknownReason'),
    confirmation:
      confirmation === undefined
        ? undefined
        : definedMembers<FilingConfirmation>({
            caseNumber: requireString(confirmation, 'caseNumber'),
            filedAt: requireString(confirmation, 'filedAt'),
            docketEntries: requireStringArray(confirmation, 'docketEntries'),
            receiptNumber: optionalString(confirmation, 'receiptNumber'),
            feeDue: optionalString(confirmation, 'feeDue'),
          }),
    receiptDocumentId: optionalString(response, 'receiptDocumentId'),
    followUps: optionalStringArray(response, 'followUps'),
    resolution:
      resolution === undefined
        ? undefined
        : definedMembers<FilingResolution>({
            outcome: requireOneOf(resolution, 'outcome', ['filed', 'not_filed']),
            resolvedBy: requireString(resolution, 'resolvedBy'),
            resolvedAt: requireString(resolution, 'resolvedAt'),
            docketCheckedAt: requireString(resolution, 'docketCheckedAt'),
            caseNumber: optionalString(resolution, 'caseNumber'),
            filedAt: optionalString(resolution, 'filedAt'),
            confirmationDocumentId: optionalString(resolution, 'confirmationDocumentId'),
          }),
  });
}

/**
 * Decodes a {@link FormPreview} — the creditor-matrix route's own
 * 200-either-way shape: `url`/`method`/`expiresAt` are absent, never null,
 * exactly when `problems` is non-empty.
 */
function formPreviewFromJson(response: DecodedResponse): FormPreview {
  return definedMembers<FormPreview>({
    problems: requireArrayOf(response, 'problems', 'CaseProblem', caseProblemFromJson),
    url: optionalString(response, 'url'),
    method: optionalString(response, 'method'),
    expiresAt: optionalString(response, 'expiresAt'),
    options: outputOptionsFromJson(childObject(response, 'options')),
  });
}

/** An array field whose every element must decode as a {@link Packet}. */
function requirePacketArray(response: DecodedResponse, key: string): readonly Packet[] {
  const value = response.json[key];
  if (!Array.isArray(value)) {
    throw malformedField(response, key, 'Packet[]');
  }
  return value.map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, `${key}[${index}]`, 'object');
    }
    return packetFromJson({
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
    });
  });
}

// ---------------------------------------------------------------------------
// Debtor decoding. Mirrors `debtor_json` in
// `services/api/src/insolvia_api/core/debtors.py`: server-stamped identity and
// `provenance` are always present, and every case-data member is absent when
// it holds nothing — including nested objects and lists, which the API prunes
// away entirely rather than sending empty.
//
// So almost everything here is an `optional*` reader, and each one distinguishes
// "absent" from "present but the wrong type": the first is the ordinary state
// of a half-finished intake, the second is a contract violation and throws.
// ---------------------------------------------------------------------------

/**
 * Builds an object out of only the members that have a value.
 *
 * A member whose value is `undefined` is left OUT rather than set to
 * `undefined`, for the reason `listCases` states about `nextCursor`: a present
 * key with an undefined value still answers `true` to `'k' in obj`, and a
 * decoded {@link Debtor} is handed straight back to `putDebtor`, so "the API
 * did not send a name" and "the name is empty" have to stay distinguishable.
 *
 * The argument type demands every member of `T` — misspell one and it is a
 * compile error, not a silently missing field — while allowing each to be
 * `undefined`. The cast at the end is sound by construction: every member was
 * produced by a reader on the line above, and a *required* member of `T` comes
 * from a `require*` reader, which throws rather than returning `undefined`.
 */
function definedMembers<T extends object>(members: {
  readonly [K in keyof T]: T[K] | undefined;
}): T {
  const built: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(members)) {
    if (value !== undefined) {
      built[key] = value;
    }
  }
  return built as T;
}

/**
 * A nested JSON object read as a {@link DecodedResponse} of its own, so every
 * reader in this file works on it unchanged, and `undefined` when the key is
 * absent. `path` carries the dotted prefix so a failure inside names the field
 * the way the API does.
 */
function optionalObject(response: DecodedResponse, key: string): DecodedResponse | undefined {
  const value = response.json[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw malformedField(response, key, 'object');
  }
  return {
    statusCode: response.statusCode,
    body: response.body,
    json: value as JsonObject,
    path: response.path === undefined ? key : `${response.path}.${key}`,
  };
}

/** {@link optionalObject} for a member the server always sends. */
function requireObject(response: DecodedResponse, key: string): DecodedResponse {
  const nested = optionalObject(response, key);
  if (nested === undefined) {
    throw malformedField(response, key, 'object');
  }
  return nested;
}

/** A number field that may be absent. `NaN`/`Infinity` cannot appear in JSON. */
function optionalNumber(response: DecodedResponse, key: string): number | undefined {
  const value = response.json[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'number') {
    throw malformedField(response, key, 'number');
  }
  return value;
}

/** An array of strings that may be absent — the API omits it when empty. */
function optionalStringArray(
  response: DecodedResponse,
  key: string,
): readonly string[] | undefined {
  const value = response.json[key];
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw malformedField(response, key, 'string[]');
  }
  return value as readonly string[];
}

/**
 * A field that must be one of `allowed`, or absent.
 *
 * Generic where {@link requireCaseChapter} and {@link requireCaseStatus} are
 * hand-written: a debtor carries four of these, and each `allowed` list is the
 * exported constant that also derives the union type — so the check and the
 * type cannot drift, and neither can drift from `core/debtors.py` without a
 * test here failing.
 */
function optionalChoice<T extends string>(
  response: DecodedResponse,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = response.json[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw malformedField(response, key, `one of ${allowed.map((one) => `"${one}"`).join(' | ')}`);
  }
  return value as T;
}

/** {@link optionalChoice} for a field the API always sends. */
function requireChoice<T extends string>(
  response: DecodedResponse,
  key: string,
  allowed: readonly T[],
): T {
  const value = optionalChoice(response, key, allowed);
  if (value === undefined) {
    throw malformedField(response, key, `one of ${allowed.map((one) => `"${one}"`).join(' | ')}`);
  }
  return value;
}

function optionalPersonName(response: DecodedResponse, key: string): PersonName | undefined {
  const nested = optionalObject(response, key);
  if (nested === undefined) {
    return undefined;
  }
  return definedMembers<PersonName>({
    given: optionalString(nested, 'given'),
    middle: optionalString(nested, 'middle'),
    surname: optionalString(nested, 'surname'),
    suffix: optionalString(nested, 'suffix'),
  });
}

/**
 * A debtor's address, `county` included — B101 line 5's County box, which a
 * debtor copied from a firm client carries (ADR 0022). Absent when the
 * response has no such member, unlike {@link libraryAddress}'s `{}`.
 */
function optionalAddress(response: DecodedResponse, key: string): Address | undefined {
  return optionalObject(response, key) === undefined ? undefined : libraryAddress(response, key);
}

function optionalVenue(response: DecodedResponse, key: string): Venue | undefined {
  const nested = optionalObject(response, key);
  if (nested === undefined) {
    return undefined;
  }
  return definedMembers<Venue>({
    basis: optionalChoice(nested, 'basis', VENUE_BASES),
    explanation: optionalString(nested, 'explanation'),
  });
}

function optionalCreditCounseling(
  response: DecodedResponse,
  key: string,
): CreditCounseling | undefined {
  const nested = optionalObject(response, key);
  if (nested === undefined) {
    return undefined;
  }
  return definedMembers<CreditCounseling>({
    status: optionalChoice(nested, 'status', COUNSELING_STATUSES),
    exemption_reason: optionalChoice(nested, 'exemption_reason', COUNSELING_EXEMPTIONS),
  });
}

/**
 * The alias rows, checked per element. Elements are reported by INDEX here
 * (`other_names_used[0]`) rather than by the id provenance addresses them
 * with: a malformed row is exactly the case where the id may be the thing
 * that is wrong, and the API's own per-row 400 keys are indexed the same way.
 */
function optionalOtherNames(
  response: DecodedResponse,
  key: string,
): readonly OtherName[] | undefined {
  const value = response.json[key];
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw malformedField(response, key, 'OtherName[]');
  }
  return value.map((item, index) => {
    const label = `${key}[${index}]`;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, label, 'object');
    }
    const row: DecodedResponse = {
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
      path: response.path === undefined ? label : `${response.path}.${label}`,
    };
    return definedMembers<OtherName>({
      id: requireString(row, 'id'),
      given: optionalString(row, 'given'),
      middle: optionalString(row, 'middle'),
      surname: optionalString(row, 'surname'),
      business_name: optionalString(row, 'business_name'),
    });
  });
}

/**
 * The `provenance` map — always present on a debtor, `{}` on a record with
 * nothing in it.
 *
 * **The keys are not validated against the field-path grammar.** The server
 * refused anything malformed on the way in, and re-deriving the grammar here
 * would put it in two places and produce a client that cannot read a record
 * the API was happy to store. What is checked is the shape of each entry,
 * which the app reads.
 */
function requireProvenanceMap(response: DecodedResponse, key: string): ProvenanceMap {
  const map = optionalObject(response, key);
  if (map === undefined) {
    throw malformedField(response, key, 'object');
  }
  const entries: Record<string, ProvenanceEntry> = {};
  for (const path of Object.keys(map.json)) {
    const entry = optionalObject(map, path);
    if (entry === undefined) {
      throw malformedField(map, path, 'object');
    }
    entries[path] = definedMembers<ProvenanceEntry>({
      source: requireChoice(entry, 'source', PROVENANCE_SOURCES),
      confirmed_by: optionalString(entry, 'confirmed_by'),
      confirmed_at: optionalString(entry, 'confirmed_at'),
      document_id: optionalString(entry, 'document_id'),
      locator: optionalObject(entry, 'locator')?.json,
      extraction_id: optionalString(entry, 'extraction_id'),
      confidence: optionalNumber(entry, 'confidence'),
      library_creditor_id: optionalString(entry, 'library_creditor_id'),
      client_id: optionalString(entry, 'client_id'),
      copied_from_case_id: optionalString(entry, 'copied_from_case_id'),
    });
  }
  return entries;
}

/** Decodes a {@link Debtor} from a response body — `debtor_json`'s exact shape. */
function debtorFromJson(response: DecodedResponse): Debtor {
  return definedMembers<Debtor>({
    id: requireString(response, 'id'),
    case_id: requireString(response, 'case_id'),
    filing_role: requireChoice(response, 'filing_role', FILING_ROLES),
    created_at: requireString(response, 'created_at'),
    updated_at: requireString(response, 'updated_at'),
    client_id: optionalString(response, 'client_id'),
    differs_from_client: optionalStringArray(response, 'differs_from_client'),
    provenance: requireProvenanceMap(response, 'provenance'),
    name: optionalPersonName(response, 'name'),
    other_names_used: optionalOtherNames(response, 'other_names_used'),
    employer_ids: optionalStringArray(response, 'employer_ids'),
    residence_address: optionalAddress(response, 'residence_address'),
    mailing_address: optionalAddress(response, 'mailing_address'),
    phone: optionalString(response, 'phone'),
    mobile: optionalString(response, 'mobile'),
    email: optionalString(response, 'email'),
    venue: optionalVenue(response, 'venue'),
    credit_counseling: optionalCreditCounseling(response, 'credit_counseling'),
    signed_at: optionalString(response, 'signed_at'),
    tax_id: optionalTaxId(response, 'tax_id'),
  });
}

/**
 * The last-four view (issue 13.12 / #382). Both members are REQUIRED once
 * the object is present — a `tax_id` without a `last_four` is not a view the
 * API ever sends, and a decoder that tolerated it would hand the screen a
 * kind with nothing to show.
 */
function optionalTaxId(response: DecodedResponse, key: string): TaxIdView | undefined {
  const nested = optionalObject(response, key);
  if (nested === undefined) {
    return undefined;
  }
  return {
    kind: requireChoice(nested, 'kind', TAX_ID_KINDS),
    last_four: requireString(nested, 'last_four'),
  };
}

/**
 * The `{"debtors": [...]}` envelope's array, checked per element — the same
 * shape as {@link requireCaseArray}, and for the same reason: a cast would
 * check nothing at runtime.
 */
function requireDebtorArray(response: DecodedResponse, key: string): readonly Debtor[] {
  const value = response.json[key];
  if (!Array.isArray(value)) {
    throw malformedField(response, key, 'Debtor[]');
  }
  return value.map((item, index) => {
    const label = `${key}[${index}]`;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, label, 'object');
    }
    return debtorFromJson({
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
      path: label,
    });
  });
}

// ---------------------------------------------------------------------------
// Generic case-entity decoding (issue #249). Mirrors `entity_json` in
// `services/api/src/insolvia_api/core/case_entities.py`: server-stamped
// identity and `provenance` are always present; every body member is absent
// when it holds nothing.
//
// THE IDENTITY ENVELOPE IS CHECKED; THE BODY IS PASSED THROUGH. That is a
// deliberate departure from `debtorFromJson`, which re-types every field. The
// ten collection bodies span some hundred members plus twenty-seven SOFA
// payload shapes, all owned and validated by the server's one parse path —
// re-deriving each per-field check here would be a second hand-written copy of
// that contract, maintained forever, whose only reader today re-serialises the
// record straight back to the same server. The contract tests still pin the
// exact wire literals per collection, so a server rename still fails this
// package first. If the app ever computes on a body field, promote that field
// to a checked read here.
// ---------------------------------------------------------------------------

/** The six members `entity_json` stamps; everything else is the body. */
const ENTITY_IDENTITY_KEYS: readonly string[] = [
  'id',
  'case_id',
  'created_at',
  'updated_at',
  'provenance',
  'amended',
];

/** Decodes a {@link CaseEntity} — `entity_json`'s exact shape. */
function caseEntityFromJson<C extends CaseCollection>(response: DecodedResponse): CaseEntity<C> {
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(response.json)) {
    if (!ENTITY_IDENTITY_KEYS.includes(key)) {
      body[key] = value;
    }
  }
  return {
    ...body,
    id: requireString(response, 'id'),
    case_id: requireString(response, 'case_id'),
    created_at: requireString(response, 'created_at'),
    updated_at: requireString(response, 'updated_at'),
    provenance: requireProvenanceMap(response, 'provenance'),
    amended: requireBoolean(response, 'amended'),
  } as CaseEntity<C>;
}

/** The `{"<collection>": [...]}` envelope's array, checked per element. */
function requireCaseEntityArray<C extends CaseCollection>(
  response: DecodedResponse,
  key: C,
): readonly CaseEntity<C>[] {
  const value = response.json[key];
  if (!Array.isArray(value)) {
    throw malformedField(response, key, 'CaseEntity[]');
  }
  return value.map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, `${key}[${index}]`, 'object');
    }
    return caseEntityFromJson<C>({
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
      path: `${key}[${index}]`,
    });
  });
}

/** Decodes a {@link Note} from a response body — `note_json`'s exact shape
 * (`insolvia_core.notes`). No `provenance` member: a note carries none. */
function noteFromJson(response: DecodedResponse): Note {
  return definedMembers<Note>({
    id: requireString(response, 'id'),
    case_id: requireString(response, 'case_id'),
    created_at: requireString(response, 'created_at'),
    updated_at: requireString(response, 'updated_at'),
    author_subject: requireString(response, 'author_subject'),
    author_name: requireString(response, 'author_name'),
    text: optionalString(response, 'text'),
    form_series: optionalString(response, 'form_series'),
  });
}

/** The `{"notes": [...]}` envelope's array, checked per element — the same
 * shape as {@link requireDebtorArray}. */
function requireNoteArray(response: DecodedResponse, key: string): readonly Note[] {
  const value = response.json[key];
  if (!Array.isArray(value)) {
    throw malformedField(response, key, 'Note[]');
  }
  return value.map((item, index) => {
    const label = `${key}[${index}]`;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, label, 'object');
    }
    return noteFromJson({
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
      path: label,
    });
  });
}

/** One matrix problem: `{"creditorId"?, "field", "message"}` (issue #94). */
function creditorMatrixProblemFromJson(response: DecodedResponse): CreditorMatrixProblem {
  return definedMembers<CreditorMatrixProblem>({
    creditorId: optionalString(response, 'creditorId'),
    field: requireString(response, 'field'),
    message: requireString(response, 'message'),
  });
}

/**
 * Decodes a {@link CreditorMatrix} — `matrix_json`'s exact shape. `content`
 * is absent, never null, when the server refused to produce the file.
 */
function caseProblemFromJson(response: DecodedResponse): CaseProblem {
  return definedMembers<CaseProblem>({
    source: requireString(response, 'source'),
    itemId: optionalString(response, 'itemId'),
    field: optionalString(response, 'field'),
    message: requireString(response, 'message'),
  });
}

/**
 * Every total is decoded as a STRING and never coerced to a number.
 *
 * `requireString` is doing real work here rather than being ceremony: a server
 * that started sending these as JSON numbers would be a silent precision bug
 * on money, and this is the boundary that turns it into a loud one.
 */
function caseTotalsFromJson(response: DecodedResponse): CaseTotals {
  return {
    realEstate: requireString(response, 'realEstate'),
    personalProperty: requireString(response, 'personalProperty'),
    assets: requireString(response, 'assets'),
    totalExempt: requireString(response, 'totalExempt'),
    totalNonExempt: requireString(response, 'totalNonExempt'),
    secured: requireString(response, 'secured'),
    priorityUnsecured: requireString(response, 'priorityUnsecured'),
    nonpriorityUnsecured: requireString(response, 'nonpriorityUnsecured'),
    liabilities: requireString(response, 'liabilities'),
    monthlyIncome: requireString(response, 'monthlyIncome'),
    monthlyExpenses: requireString(response, 'monthlyExpenses'),
    monthlyExcess: requireString(response, 'monthlyExcess'),
  };
}

function caseSummaryFromJson(response: DecodedResponse): CaseSummary {
  return {
    readyToFile: requireBoolean(response, 'readyToFile'),
    problems: requireArrayOf(response, 'problems', 'CaseProblem', caseProblemFromJson),
    totals: caseTotalsFromJson(childObject(response, 'totals')),
    liens: caseLiensFromJson(childObject(response, 'liens')),
  };
}

/**
 * One row of `liens_json` — `claim_lien_json`'s exact shape. Money stays a
 * string (the `caseTotalsFromJson` argument), and the portions are decoded
 * as optional because the server omits a figure it cannot derive yet rather
 * than sending null or zero.
 */
function claimLienFromJson(response: DecodedResponse): ClaimLien {
  const source = requireString(response, 'unsecuredSource');
  if (source !== 'manual' && source !== 'derived') {
    throw malformedField(response, 'unsecuredSource', "'manual' | 'derived'");
  }
  return definedMembers<ClaimLien>({
    claimId: requireString(response, 'claimId'),
    assetId: optionalString(response, 'assetId'),
    lienPosition: optionalNumber(response, 'lienPosition'),
    amount: optionalString(response, 'amount'),
    collateralDescription: optionalString(response, 'collateralDescription'),
    collateralValue: optionalString(response, 'collateralValue'),
    seniorLiens: requireString(response, 'seniorLiens'),
    securedAmount: optionalString(response, 'securedAmount'),
    unsecuredAmount: optionalString(response, 'unsecuredAmount'),
    unsecuredSource: source,
  });
}

function assetLiensFromJson(response: DecodedResponse): AssetLiens {
  return {
    assetId: requireString(response, 'assetId'),
    claimIds: requireStringArray(response, 'claimIds'),
    securedTotal: requireString(response, 'securedTotal'),
  };
}

function caseLiensFromJson(response: DecodedResponse): CaseLiens {
  return {
    claims: requireArrayOf(response, 'claims', 'ClaimLien', claimLienFromJson),
    assets: requireArrayOf(response, 'assets', 'AssetLiens', assetLiensFromJson),
  };
}

// ── The Schedule C workbench (issue #346) — `schemas/exemption_analysis.ExemptionAnalysis`'s exact shape.
// Money stays a string (the `caseTotalsFromJson` argument); an unknown
// figure is JSON null and stays null, because the panel labels every box
// and needs to know WHICH one is missing (the standards route's rule).

function exemptionElectionOptionFromJson(response: DecodedResponse): ExemptionElectionOption {
  return {
    value: requireExemptionSet(response, 'value'),
    schemeId: requireString(response, 'schemeId'),
    name: requireString(response, 'name'),
  };
}

function exemptionElectionFromJson(response: DecodedResponse): ExemptionElection {
  return {
    stored: requireNullableExemptionSet(response, 'stored'),
    effective: requireNullableExemptionSet(response, 'effective'),
    state: requireNullableString(response, 'state'),
    optedOut: requireNullableBoolean(response, 'optedOut'),
    optOutCitation: requireNullableString(response, 'optOutCitation'),
    options: requireArrayOf(
      response,
      'options',
      'ExemptionElectionOption',
      exemptionElectionOptionFromJson,
    ),
  };
}

function exemptionEntryFromJson(response: DecodedResponse): ExemptionEntryAvailability {
  return {
    entryId: requireString(response, 'entryId'),
    category: requireString(response, 'category'),
    description: requireString(response, 'description'),
    citation: requireString(response, 'citation'),
    unlimited: requireBoolean(response, 'unlimited'),
    limit: requireNullableString(response, 'limit'),
    perItemAmount: requireNullableString(response, 'perItemAmount'),
    carryover: requireNullableString(response, 'carryover'),
    claimed: requireString(response, 'claimed'),
    available: requireNullableString(response, 'available'),
    notes: requireString(response, 'notes'),
  };
}

function statutoryLimitFigureFromJson(response: DecodedResponse): StatutoryLimitFigure {
  return {
    limitId: requireString(response, 'limitId'),
    citation: requireString(response, 'citation'),
    description: requireString(response, 'description'),
    amount: requireString(response, 'amount'),
  };
}

function exemptionLookbacksFromJson(response: DecodedResponse): ExemptionLookbacks {
  return {
    section522o: requireString(response, 'section522o'),
    section522p: requireString(response, 'section522p'),
    section522q: requireString(response, 'section522q'),
    domicilePeriodStart: requireString(response, 'domicilePeriodStart'),
  };
}

function assetExemptionClaimFromJson(response: DecodedResponse): AssetExemptionClaim {
  return {
    exemptionId: requireString(response, 'exemptionId'),
    statuteCitation: requireNullableString(response, 'statuteCitation'),
    amount: requireNullableString(response, 'amount'),
    claimsFullFmv: requireNullableBoolean(response, 'claimsFullFmv'),
    acquiredWithin1215Days: requireNullableBoolean(response, 'acquiredWithin1215Days'),
    claimed: requireString(response, 'claimed'),
    knownStatute: requireBoolean(response, 'knownStatute'),
  };
}

function assetExemptionFiguresFromJson(response: DecodedResponse): AssetExemptionFigures {
  const suggestions = childObject(response, 'suggestions');
  const built: Record<string, string> = {};
  for (const key of Object.keys(suggestions.json)) {
    built[key] = requireString(suggestions, key);
  }
  return {
    assetId: requireString(response, 'assetId'),
    description: requireNullableString(response, 'description'),
    category: requireNullableString(response, 'category'),
    currentValue: requireNullableString(response, 'currentValue'),
    liens: requireString(response, 'liens'),
    netEquity: requireNullableString(response, 'netEquity'),
    claimed: requireString(response, 'claimed'),
    unexempt: requireNullableString(response, 'unexempt'),
    homesteadCap: requireNullableString(response, 'homesteadCap'),
    capApplied: requireBoolean(response, 'capApplied'),
    claims: requireArrayOf(response, 'claims', 'AssetExemptionClaim', assetExemptionClaimFromJson),
    suggestions: built,
  };
}

function exemptionAnalysisFromJson(response: DecodedResponse): ExemptionAnalysis {
  const source = requireString(response, 'asOfSource');
  if (source !== 'expected_filing_date' && source !== 'today') {
    throw malformedField(response, 'asOfSource', "'expected_filing_date' | 'today'");
  }
  return {
    asOf: requireString(response, 'asOf'),
    asOfSource: source,
    election: exemptionElectionFromJson(childObject(response, 'election')),
    entries: requireArrayOf(
      response,
      'entries',
      'ExemptionEntryAvailability',
      exemptionEntryFromJson,
    ),
    limits: requireArrayOf(
      response,
      'limits',
      'StatutoryLimitFigure',
      statutoryLimitFigureFromJson,
    ),
    lookbacks: exemptionLookbacksFromJson(childObject(response, 'lookbacks')),
    assets: requireArrayOf(
      response,
      'assets',
      'AssetExemptionFigures',
      assetExemptionFiguresFromJson,
    ),
    warnings: requireStringArray(response, 'warnings'),
    problems: requireStringArray(response, 'problems'),
  };
}

function nationalStandardsFiguresFromJson(response: DecodedResponse): NationalStandardsFigures {
  return {
    releaseId: requireString(response, 'releaseId'),
    allowance: requireNullableString(response, 'allowance'),
    oopHealthcareUnder65: requireNullableString(response, 'oopHealthcareUnder65'),
    oopHealthcare65AndOlder: requireNullableString(response, 'oopHealthcare65AndOlder'),
  };
}

function localStandardsFiguresFromJson(response: DecodedResponse): LocalStandardsFigures {
  return {
    releaseId: requireString(response, 'releaseId'),
    housingNonMortgage: requireNullableString(response, 'housingNonMortgage'),
    housingMortgageRent: requireNullableString(response, 'housingMortgageRent'),
    transportationPublicNational: requireNullableString(response, 'transportationPublicNational'),
    transportationOwnershipOneCar: requireNullableString(response, 'transportationOwnershipOneCar'),
    transportationOwnershipTwoCars: requireNullableString(
      response,
      'transportationOwnershipTwoCars',
    ),
    transportationOperatingOneCar: requireNullableString(response, 'transportationOperatingOneCar'),
    transportationOperatingTwoCars: requireNullableString(
      response,
      'transportationOperatingTwoCars',
    ),
  };
}

function caseStandardsFromJson(response: DecodedResponse): CaseStandards {
  return {
    asOf: requireString(response, 'asOf'),
    state: requireNullableString(response, 'state'),
    county: requireNullableString(response, 'county'),
    householdSize: requireNullableNumber(response, 'householdSize'),
    jurisdictionSource: requireNullableString(response, 'jurisdictionSource'),
    nationalStandards: nationalStandardsFiguresFromJson(childObject(response, 'nationalStandards')),
    localStandards: localStandardsFiguresFromJson(childObject(response, 'localStandards')),
    problems: requireStringArray(response, 'problems'),
  };
}

// --- the means-test trace (issue #349) ---------------------------------------
// `MeansTest` in services/api/src/insolvia_api/api/schemas/means_test.py
// is the shape; money is STRINGS throughout, for the reason `caseTotalsFromJson`
// gives.

function cmiEntryFromJson(response: DecodedResponse): CmiEntry {
  return {
    receivedOn: requireString(response, 'receivedOn'),
    amount: requireString(response, 'amount'),
    description: requireString(response, 'description'),
  };
}

function cmiLineFromJson(response: DecodedResponse): CmiLine {
  return definedMembers<CmiLine>({
    category: requireString(response, 'category'),
    label: requireString(response, 'label'),
    totalReceived: requireString(response, 'totalReceived'),
    monthlyAverage: requireString(response, 'monthlyAverage'),
    citation: requireString(response, 'citation'),
    note: requireString(response, 'note'),
    entries: requireArrayOf(response, 'entries', 'CmiEntry', cmiEntryFromJson),
    grossMonthlyAverage: optionalString(response, 'grossMonthlyAverage'),
    expensesMonthlyAverage: optionalString(response, 'expensesMonthlyAverage'),
  });
}

function cmiColumnFromJson(response: DecodedResponse): CmiColumn {
  return {
    column: requireChoice(response, 'column', INCOME_COLUMNS),
    lines: requireArrayOf(response, 'lines', 'CmiLine', cmiLineFromJson),
    excluded: requireArrayOf(response, 'excluded', 'CmiLine', cmiLineFromJson),
    monthlyTotal: requireString(response, 'monthlyTotal'),
  };
}

function cmiGapFromJson(response: DecodedResponse): CmiGap {
  return {
    employer: requireString(response, 'employer'),
    months: requireStringArray(response, 'months'),
  };
}

function cmiTraceFromJson(response: DecodedResponse): CmiTrace {
  const window = childObject(response, 'window');
  return {
    window: {
      filingDate: requireString(window, 'filingDate'),
      start: requireString(window, 'start'),
      end: requireString(window, 'end'),
      months: requireStringArray(window, 'months'),
    },
    columns: requireArrayOf(response, 'columns', 'CmiColumn', cmiColumnFromJson),
    combinedMonthlyTotal: requireString(response, 'combinedMonthlyTotal'),
    annualized: requireString(response, 'annualized'),
    gaps: requireArrayOf(response, 'gaps', 'CmiGap', cmiGapFromJson),
    problems: requireStringArray(response, 'problems'),
  };
}

function medianComparisonFromJson(response: DecodedResponse): MedianComparison {
  return {
    state: requireString(response, 'state'),
    householdSize: requireNumber(response, 'householdSize'),
    monthlyCmi: requireString(response, 'monthlyCmi'),
    annualizedCmi: requireString(response, 'annualizedCmi'),
    annualMedian: requireString(response, 'annualMedian'),
    aboveMedian: requireBoolean(response, 'aboveMedian'),
    source: requireString(response, 'source'),
  };
}

function meansTestLineFromJson(response: DecodedResponse): MeansTestLine {
  return {
    form: requireChoice(response, 'form', MEANS_TEST_FORMS),
    line: requireString(response, 'line'),
    label: requireString(response, 'label'),
    amount: requireString(response, 'amount'),
    source: requireString(response, 'source'),
  };
}

function meansTestChapter13FromJson(response: DecodedResponse): MeansTestChapter13 {
  return {
    commitmentPeriodMonths: requireNumber(response, 'commitmentPeriodMonths'),
    commitmentSource: requireString(response, 'commitmentSource'),
    commitmentMaritalAdjustment: requireString(response, 'commitmentMaritalAdjustment'),
    commitmentMonthlyIncome: requireString(response, 'commitmentMonthlyIncome'),
    commitmentAnnualizedIncome: requireString(response, 'commitmentAnnualizedIncome'),
    commitmentAnnualMedian: requireString(response, 'commitmentAnnualMedian'),
    disposableIncomeRequired: requireBoolean(response, 'disposableIncomeRequired'),
    monthlyDisposableIncome: requireNullableString(response, 'monthlyDisposableIncome'),
  };
}

function householdFigureFromJson(response: DecodedResponse): HouseholdFigure {
  return {
    value: requireNullableNumber(response, 'value'),
    source: requireNullableString(response, 'source'),
  };
}

/**
 * A nested object the API sends as JSON `null` when it has no answer yet —
 * the means test's `comparison`. `null` stays `null`; absence is still a
 * contract violation.
 */
function nullableObject(response: DecodedResponse, key: string): DecodedResponse | null {
  if (response.json[key] === null) {
    return null;
  }
  return childObject(response, key);
}

function requireNullableChoice<T extends string>(
  response: DecodedResponse,
  key: string,
  allowed: readonly T[],
): T | null {
  if (response.json[key] === null) {
    return null;
  }
  return requireChoice(response, key, allowed);
}

function caseMeansTestFromJson(response: DecodedResponse): CaseMeansTest {
  const jurisdiction = childObject(response, 'jurisdiction');
  const marital = childObject(response, 'maritalFilingStatus');
  const household = childObject(response, 'household');
  const exemptions = childObject(response, 'exemptions');
  const debt = childObject(response, 'debt');
  const comparison = nullableObject(response, 'comparison');
  const chapter13 = nullableObject(response, 'chapter13');
  return {
    asOf: requireString(response, 'asOf'),
    asOfSource: requireString(response, 'asOfSource'),
    chapter: requireNumber(response, 'chapter'),
    releaseIds: requireStringRecord(response, 'releaseIds'),
    jurisdiction: {
      state: requireNullableString(jurisdiction, 'state'),
      county: requireNullableString(jurisdiction, 'county'),
      district: requireString(jurisdiction, 'district'),
    },
    maritalFilingStatus: {
      value: requireNullableChoice(marital, 'value', MARITAL_FILING_STATUSES),
      source: requireString(marital, 'source'),
    },
    household: {
      peopleUnder65: requireNullableNumber(household, 'peopleUnder65'),
      people65OrOlder: requireNullableNumber(household, 'people65OrOlder'),
      medianHouseholdSize: householdFigureFromJson(childObject(household, 'medianHouseholdSize')),
      irsFamilySize: householdFigureFromJson(childObject(household, 'irsFamilySize')),
      irsHousingFamilySize: householdFigureFromJson(childObject(household, 'irsHousingFamilySize')),
      childrenUnder18: requireNumber(household, 'childrenUnder18'),
    },
    exemptions: {
      nonConsumerDebts: requireBoolean(exemptions, 'nonConsumerDebts'),
      disabledVeteran: requireBoolean(exemptions, 'disabledVeteran'),
      reservistNationalGuard: requireBoolean(exemptions, 'reservistNationalGuard'),
      applied: requireNullableChoice(exemptions, 'applied', PRESUMPTION_EXEMPTIONS),
      rule: requireNullableString(exemptions, 'rule'),
      available: requireStringArray(exemptions, 'available').map((flag, index) => {
        if (!PRESUMPTION_EXEMPTIONS.includes(flag as PresumptionExemption)) {
          throw malformedField(exemptions, `available[${index}]`, 'a presumption exemption');
        }
        return flag as PresumptionExemption;
      }),
    },
    cmi: cmiTraceFromJson(childObject(response, 'cmi')),
    debt: {
      priorityTotal: requireString(debt, 'priorityTotal'),
      nonpriorityUnsecuredTotal: requireString(debt, 'nonpriorityUnsecuredTotal'),
    },
    comparison: comparison === null ? null : medianComparisonFromJson(comparison),
    outcome: requireChoice(response, 'outcome', MEANS_TEST_OUTCOMES),
    determinedBy: requireNullableString(response, 'determinedBy'),
    lines: requireArrayOf(response, 'lines', 'MeansTestLine', meansTestLineFromJson),
    chapter13: chapter13 === null ? null : meansTestChapter13FromJson(chapter13),
    problems: requireStringArray(response, 'problems'),
  };
}

// --- the Chapter 13 plan calculator (issue #366) -------------------------------
// `PlanCalculation` in services/api/src/insolvia_api/api/schemas/plan.py
// is the shape; money and rates are STRINGS, the `caseTotalsFromJson` reason.

function planPayoutRowFromJson(response: DecodedResponse): PlanPayoutRow {
  return {
    key: requireString(response, 'key'),
    label: requireString(response, 'label'),
    claimId: requireNullableString(response, 'claimId'),
    treatment: requireNullableString(response, 'treatment'),
    allowed: requireString(response, 'allowed'),
    monthlyPayment: requireNullableString(response, 'monthlyPayment'),
    rate: requireNullableString(response, 'rate'),
    principal: requireString(response, 'principal'),
    interest: requireString(response, 'interest'),
    payout: requireString(response, 'payout'),
    firstMonth: requireNullableNumber(response, 'firstMonth'),
    lastMonth: requireNullableNumber(response, 'lastMonth'),
    monthsPaid: requireNumber(response, 'monthsPaid'),
    unpaid: requireString(response, 'unpaid'),
    source: requireString(response, 'source'),
  };
}

function planClassFromJson(response: DecodedResponse): PlanClass {
  return {
    key: requireChoice(response, 'key', PLAN_CLASSES),
    label: requireString(response, 'label'),
    allowed: requireString(response, 'allowed'),
    principal: requireString(response, 'principal'),
    interest: requireString(response, 'interest'),
    payout: requireString(response, 'payout'),
    unpaid: requireString(response, 'unpaid'),
    firstMonth: requireNullableNumber(response, 'firstMonth'),
    lastMonth: requireNullableNumber(response, 'lastMonth'),
    rows: requireArrayOf(response, 'rows', 'PlanPayoutRow', planPayoutRowFromJson),
  };
}

function planPoolClaimFromJson(response: DecodedResponse): PlanPoolClaim {
  return {
    claimId: requireString(response, 'claimId'),
    label: requireString(response, 'label'),
    amount: requireString(response, 'amount'),
    source: requireString(response, 'source'),
  };
}

function sourcedAmountFromJson(response: DecodedResponse): SourcedAmount {
  return {
    amount: requireString(response, 'amount'),
    source: requireString(response, 'source'),
  };
}

function liquidationAssetFromJson(response: DecodedResponse): LiquidationAsset {
  return {
    assetId: requireString(response, 'assetId'),
    description: requireNullableString(response, 'description'),
    value: requireString(response, 'value'),
    liens: requireString(response, 'liens'),
    exempt: requireString(response, 'exempt'),
    unexempt: requireString(response, 'unexempt'),
  };
}

function planCalculationFromJson(response: DecodedResponse): PlanCalculation {
  const commitment = childObject(response, 'commitmentPeriod');
  const funding = childObject(response, 'funding');
  const unsecured = childObject(response, 'unsecured');
  const feasibility = childObject(response, 'feasibility');
  const excess = nullableObject(feasibility, 'scheduleJExcess');
  const liquidation = childObject(response, 'liquidation');
  const best = childObject(response, 'bestInterests');
  return {
    planPresent: requireBoolean(response, 'planPresent'),
    chapter: requireNumber(response, 'chapter'),
    commitmentPeriod: {
      months: requireNullableNumber(commitment, 'months'),
      source: requireNullableString(commitment, 'source'),
    },
    funding: {
      termMonths: requireNullableNumber(funding, 'termMonths'),
      termSource: requireNullableString(funding, 'termSource'),
      basePayment: requireNullableString(funding, 'basePayment'),
      baseSource: requireNullableString(funding, 'baseSource'),
      schedule: requireArrayOf(funding, 'schedule', 'PlanScheduledPayment', (row) => ({
        month: requireNumber(row, 'month'),
        payment: requireString(row, 'payment'),
      })),
      lumpSums: requireArrayOf(funding, 'lumpSums', 'PlanReceivedLumpSum', (row) => ({
        month: requireNumber(row, 'month'),
        amount: requireString(row, 'amount'),
        description: requireNullableString(row, 'description'),
      })),
      total: requireString(funding, 'total'),
    },
    trusteePercentage: requireNullableString(response, 'trusteePercentage'),
    classes: requireArrayOf(response, 'classes', 'PlanClass', planClassFromJson),
    unsecured: {
      pool: requireArrayOf(unsecured, 'pool', 'PlanPoolClaim', planPoolClaimFromJson),
      poolTotal: requireString(unsecured, 'poolTotal'),
      target: requireNullableString(unsecured, 'target'),
      targetSource: requireNullableString(unsecured, 'targetSource'),
      percentage: requireNullableString(unsecured, 'percentage'),
    },
    feasibility: {
      feasible: requireNullableBoolean(feasibility, 'feasible'),
      totalFunding: requireString(feasibility, 'totalFunding'),
      totalDistributed: requireString(feasibility, 'totalDistributed'),
      surplus: requireString(feasibility, 'surplus'),
      shortfall: requireString(feasibility, 'shortfall'),
      reasons: requireStringArray(feasibility, 'reasons'),
      scheduleJExcess: excess === null ? null : sourcedAmountFromJson(excess),
      exceedsScheduleJ: requireNullableBoolean(feasibility, 'exceedsScheduleJ'),
    },
    liquidation: {
      assets: requireArrayOf(liquidation, 'assets', 'LiquidationAsset', liquidationAssetFromJson),
      propertyTotal: requireString(liquidation, 'propertyTotal'),
      liensTotal: requireString(liquidation, 'liensTotal'),
      exemptionsTotal: requireString(liquidation, 'exemptionsTotal'),
      unexemptTotal: requireString(liquidation, 'unexemptTotal'),
      trusteeCommission: requireString(liquidation, 'trusteeCommission'),
      trusteeCommissionRule: requireString(liquidation, 'trusteeCommissionRule'),
      otherCosts: requireString(liquidation, 'otherCosts'),
      otherCostsSource: requireString(liquidation, 'otherCostsSource'),
      priorityTotal: requireString(liquidation, 'priorityTotal'),
      available: requireString(liquidation, 'available'),
      pool: requireArrayOf(liquidation, 'pool', 'PlanPoolClaim', planPoolClaimFromJson),
      poolTotal: requireString(liquidation, 'poolTotal'),
      percentage: requireNullableString(liquidation, 'percentage'),
    },
    bestInterests: {
      planPercentage: requireNullableString(best, 'planPercentage'),
      liquidationPercentage: requireNullableString(best, 'liquidationPercentage'),
      planUnsecuredValue: requireString(best, 'planUnsecuredValue'),
      presentValueRate: requireNullableString(best, 'presentValueRate'),
      passes: requireNullableBoolean(best, 'passes'),
      rule: requireString(best, 'rule'),
    },
    warnings: requireStringArray(response, 'warnings'),
    problems: requireStringArray(response, 'problems'),
  };
}

function planScenarioFromJson(response: DecodedResponse): PlanScenario {
  return {
    label: requireNullableString(response, 'label'),
    calculation: planCalculationFromJson(childObject(response, 'calculation')),
  };
}

function creditorMatrixFromJson(response: DecodedResponse): CreditorMatrix {
  return definedMembers<CreditorMatrix>({
    fileName: requireString(response, 'fileName'),
    creditorCount: requireNumber(response, 'creditorCount'),
    duplicatesOmitted: requireNumber(response, 'duplicatesOmitted'),
    problems: requireArrayOf(
      response,
      'problems',
      'CreditorMatrixProblem',
      creditorMatrixProblemFromJson,
    ),
    content: optionalString(response, 'content'),
  });
}

/**
 * An array field whose every element must decode as `T` — checked per-element,
 * never cast, the same rule {@link requireCaseArray} follows. Generic because
 * three firm endpoints need it and copying the element-shape check three times
 * is how one of them ends up not doing it.
 */
function requireArrayOf<T>(
  response: DecodedResponse,
  key: string,
  typeName: string,
  decode: (element: DecodedResponse) => T,
): readonly T[] {
  const value = response.json[key];
  if (!Array.isArray(value)) {
    throw malformedField(response, key, `${typeName}[]`);
  }
  return value.map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw malformedField(response, `${key}[${index}]`, 'object');
    }
    return decode({
      statusCode: response.statusCode,
      body: response.body,
      json: item as JsonObject,
      path: response.path === undefined ? `${key}[${index}]` : `${response.path}.${key}[${index}]`,
    });
  });
}

const CLIENT_ROLES: readonly ClientRole[] = ['debtor_1', 'debtor_2'];
const PORTAL_CLIENT_STATUSES: readonly PortalClientStatus[] = ['invited', 'active', 'revoked'];

function requireClientRoles(response: DecodedResponse, key: string): readonly ClientRole[] {
  const roles = requireStringArray(response, key);
  if (roles.length === 0 || roles.some((role) => !CLIENT_ROLES.includes(role as ClientRole))) {
    throw malformedField(response, key, 'ClientRole[] (non-empty)');
  }
  return roles as readonly ClientRole[];
}

function requireClientRole(response: DecodedResponse, key: string): ClientRole {
  return requireChoice(response, key, CLIENT_ROLES);
}

function portalQuestionFromJson(response: DecodedResponse): PortalQuestion {
  const help = optionalString(response, 'help');
  return {
    id: requireString(response, 'id'),
    text: requireString(response, 'text'),
    ...(help === undefined ? {} : { help }),
    repeats: requireBoolean(response, 'repeats'),
    perDebtor: requireBoolean(response, 'perDebtor'),
    inputs: requireArrayOf(response, 'inputs', 'PortalQuestionInput', (input) => {
      const inputHelp = optionalString(input, 'help');
      return {
        key: requireString(input, 'key'),
        label: requireString(input, 'label'),
        type: requireChoice(input, 'type', PORTAL_INPUT_TYPES),
        required: requireBoolean(input, 'required'),
        ...(inputHelp === undefined ? {} : { help: inputHelp }),
      };
    }),
  };
}

function portalAnswerFromJson(response: DecodedResponse): PortalAnswer {
  return {
    id: requireString(response, 'id'),
    questionId: requireString(response, 'questionId'),
    sectionId: requireQuestionnaireSectionId(response, 'sectionId'),
    filingRole: requireClientRole(response, 'filingRole'),
    value: childObject(response, 'value').json,
    status: requireCandidateStatus(response, 'status'),
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
  };
}

function candidateQuestionFromJson(response: DecodedResponse): CandidateQuestion {
  return {
    id: requireString(response, 'id'),
    sectionId: requireQuestionnaireSectionId(response, 'sectionId'),
    sectionTitle: requireString(response, 'sectionTitle'),
    text: requireString(response, 'text'),
    filingRole: requireClientRole(response, 'filingRole'),
  };
}

function portalClientFromJson(response: DecodedResponse): PortalClient {
  return {
    subject: requireString(response, 'subject'),
    email: requireString(response, 'email'),
    displayName: requireString(response, 'displayName'),
    roles: requireClientRoles(response, 'roles'),
    status: requireChoice(response, 'status', PORTAL_CLIENT_STATUSES),
    invitedBy: requireString(response, 'invitedBy'),
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
  };
}

const FIRM_ROLES: readonly FirmRole[] = ['attorney', 'paralegal', 'staff'];
const PERMISSION_LEVELS: readonly PermissionLevel[] = ['hidden', 'view_only', 'add_edit'];
const FIRM_USER_STATUSES = ['active', 'disabled'] as const;
const FIRM_FEATURES = [
  'cases',
  'intake',
  'documents',
  'extraction_review',
  'creditor_library',
  'notes',
  'events',
  'tasks',
  'clients',
  'client_portal',
  'electronic_filing',
  'firm_administration',
] as const;

function requireFirmRole(response: DecodedResponse, key: string): FirmRole {
  const value = response.json[key];
  if (typeof value !== 'string' || !FIRM_ROLES.includes(value as FirmRole)) {
    throw malformedField(response, key, FIRM_ROLES.join(' | '));
  }
  return value as FirmRole;
}

/**
 * The permission map, checked key by key.
 *
 * A FEATURE THIS VERSION DOES NOT KNOW IS DROPPED, and an unknown LEVEL makes
 * the whole map malformed. The asymmetry is deliberate and matches the
 * server's: a new feature added server-side must not break an older client, so
 * an unrecognised key is skipped and reads as `hidden` through
 * {@link permits}' caller — fail closed. An unrecognised LEVEL on a feature we
 * DO know cannot be ranked at all, and guessing would be the one direction
 * that can over-grant.
 */
function requirePermissions(
  response: DecodedResponse,
  key: string,
): Readonly<Record<FirmFeature, PermissionLevel>> {
  const value = response.json[key];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw malformedField(response, key, 'object');
  }
  const source = value as Record<string, unknown>;
  const permissions: Partial<Record<FirmFeature, PermissionLevel>> = {};
  for (const feature of FIRM_FEATURES) {
    const level = source[feature];
    if (level === undefined) continue;
    if (typeof level !== 'string' || !PERMISSION_LEVELS.includes(level as PermissionLevel)) {
      throw malformedField(response, `${key}.${feature}`, PERMISSION_LEVELS.join(' | '));
    }
    permissions[feature] = level as PermissionLevel;
  }
  // Anything the server did not send is `hidden`. A client that treated a
  // missing key as permissive would show a button the server refuses.
  for (const feature of FIRM_FEATURES) {
    permissions[feature] ??= 'hidden';
  }
  return permissions as Record<FirmFeature, PermissionLevel>;
}

const FIRM_STATUSES = ['active', 'suspended'] as const;

function firmFromJson(response: DecodedResponse): Firm {
  const status = response.json.status;
  if (typeof status !== 'string' || !(FIRM_STATUSES as readonly string[]).includes(status)) {
    throw malformedField(response, 'status', FIRM_STATUSES.join(' | '));
  }
  return {
    id: requireString(response, 'id'),
    name: requireString(response, 'name'),
    status: status as FirmStatus,
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
    ...firmDefaultsFromJson(response),
  };
}

/**
 * The firm defaults every firm-shaped response carries (issue #360). The
 * server sends explicit nulls; a key that is ABSENT also reads as null here,
 * deliberately — these ride on the `/v1/me` firm block too, and a block from
 * an API a step behind this client must not make sign-in fail over a
 * default nobody has set. The dedicated contract tests pin the nulls.
 */
function firmDefaultsFromJson(response: DecodedResponse): {
  defaultCourt: string | null;
  defaultDivision: string | null;
  defaultChapter: CaseChapter | null;
  letterhead: Letterhead | null;
} {
  const chapter = response.json.defaultChapter;
  if (
    chapter !== undefined &&
    chapter !== null &&
    chapter !== 7 &&
    chapter !== 11 &&
    chapter !== 12 &&
    chapter !== 13
  ) {
    throw malformedField(response, 'defaultChapter', 'one of 7 | 11 | 12 | 13 | null');
  }
  const letterhead = objectOrNone(response, 'letterhead');
  return {
    defaultCourt: requireNullableStringOrAbsent(response, 'defaultCourt'),
    defaultDivision: requireNullableStringOrAbsent(response, 'defaultDivision'),
    defaultChapter: (chapter as CaseChapter | null | undefined) ?? null,
    letterhead:
      letterhead === undefined
        ? null
        : definedMembers<Letterhead>({
            name: optionalString(letterhead, 'name'),
            address: libraryAddress(letterhead, 'address'),
            phone: optionalString(letterhead, 'phone'),
            email: optionalString(letterhead, 'email'),
          }),
  };
}

/**
 * An object field the server sends as explicit `null` when unset, and which
 * an older API may omit: `null` and absent both read as "none" here.
 * `optionalObject` reads `null` as malformed (a missing OBJECT) and
 * `nullableObject` reads absence as malformed — each the right strictness for
 * its fields; the firm defaults, the signature block and a division's
 * courthouse are the three whose contract is "object, null, or not yet sent".
 */
function objectOrNone(response: DecodedResponse, key: string): DecodedResponse | undefined {
  return response.json[key] === null ? undefined : optionalObject(response, key);
}

/** A `signatureBlock` field: an object, `null`, or (tolerated) absent → `null`. */
function nullableSignatureBlock(response: DecodedResponse, key: string): SignatureBlock | null {
  const nested = objectOrNone(response, key);
  if (nested === undefined) return null;
  return definedMembers<SignatureBlock>({
    bar_number: optionalString(nested, 'bar_number'),
    bar_state: optionalString(nested, 'bar_state'),
    firm_name: optionalString(nested, 'firm_name'),
    address: libraryAddress(nested, 'address'),
    phone: optionalString(nested, 'phone'),
    email: optionalString(nested, 'email'),
  });
}

function courtDistrictFromJson(response: DecodedResponse): CourtDistrict {
  const caseUpload = optionalObject(response, 'caseUpload');
  if (caseUpload === undefined) {
    throw malformedField(response, 'caseUpload', 'object');
  }
  return {
    code: requireString(response, 'code'),
    courtId: requireNullableString(response, 'courtId'),
    name: requireString(response, 'name'),
    state: requireString(response, 'state'),
    circuit: requireNumber(response, 'circuit'),
    website: requireString(response, 'website'),
    divisions: requireArrayOf(response, 'divisions', 'CourtDivision', courtDivisionFromJson),
    caseUpload: {
      status: requireString(caseUpload, 'status'),
      verifiedAt: requireNullableString(caseUpload, 'verifiedAt'),
    },
  };
}

/** A string, `null`, or (tolerated) absent → `null`. See {@link firmDefaultsFromJson}. */
function requireNullableStringOrAbsent(response: DecodedResponse, key: string): string | null {
  const value = response.json[key];
  if (value === undefined || value === null) return null;
  return requireString(response, key);
}

function courtDivisionFromJson(response: DecodedResponse): CourtDivision {
  const courthouse = objectOrNone(response, 'courthouse');
  return {
    code: requireString(response, 'code'),
    name: requireString(response, 'name'),
    officeCode: requireNullableString(response, 'officeCode'),
    officeCodeVerified: requireBoolean(response, 'officeCodeVerified'),
    courthouse:
      courthouse === undefined
        ? null
        : {
            name: requireString(courthouse, 'name'),
            line1: requireString(courthouse, 'line1'),
            line2: requireNullableString(courthouse, 'line2'),
            city: requireString(courthouse, 'city'),
            state: requireString(courthouse, 'state'),
            postal_code: requireString(courthouse, 'postal_code'),
          },
    counties: requireArrayOf(response, 'counties', 'County', (county) => ({
      name: requireString(county, 'name'),
      fips: requireString(county, 'fips'),
    })),
  };
}

/**
 * A snake_case address decoder, `county` included — it is the same
 * `fields.Address` the debtor's residence address is, and the county is there
 * because it exists on that shared shape. `{}` when absent;
 * {@link optionalAddress} is the absent-means-undefined wrapper debtors use.
 */
function libraryAddress(response: DecodedResponse, key: string): Address {
  const nested = optionalObject(response, key);
  if (nested === undefined) {
    return {};
  }
  return definedMembers<Address>({
    line1: optionalString(nested, 'line1'),
    line2: optionalString(nested, 'line2'),
    city: optionalString(nested, 'city'),
    state: optionalString(nested, 'state'),
    postal_code: optionalString(nested, 'postal_code'),
    county: optionalString(nested, 'county'),
  });
}

function libraryNoticePartyFromJson(response: DecodedResponse): NoticeParty {
  return {
    id: requireString(response, 'id'),
    name: optionalString(response, 'name'),
    address: libraryAddress(response, 'address'),
    account_last4: optionalString(response, 'account_last4'),
  };
}

function filingCredentialFromJson(response: DecodedResponse): FilingCredential {
  return {
    id: requireString(response, 'id'),
    login: requireString(response, 'login'),
    courts: requireStringArray(response, 'courts'),
    status: requireChoice(response, 'status', ['active'] as const),
    created_at: requireString(response, 'created_at'),
    updated_at: requireString(response, 'updated_at'),
  };
}

function filingAuthorizationFromJson(response: DecodedResponse): FilingAuthorizationStatus {
  const text = requireObject(response, 'text');
  const signature = response.json.signature === null ? null : requireObject(response, 'signature');
  return {
    text: {
      version: requireString(text, 'version'),
      digest: requireString(text, 'digest'),
      text: requireString(text, 'text'),
    },
    current_version: requireString(response, 'current_version'),
    current: requireBoolean(response, 'current'),
    signature:
      signature === null
        ? null
        : {
            id: requireString(signature, 'id'),
            text_version: requireString(signature, 'text_version'),
            text_digest: requireString(signature, 'text_digest'),
            signed_at: requireString(signature, 'signed_at'),
          },
  };
}

function libraryCreditorFromJson(response: DecodedResponse): LibraryCreditor {
  const parties =
    response.json.additional_notice_parties === undefined
      ? []
      : requireArrayOf(
          response,
          'additional_notice_parties',
          'NoticeParty',
          libraryNoticePartyFromJson,
        );
  return {
    id: requireString(response, 'id'),
    name: requireString(response, 'name'),
    address: libraryAddress(response, 'address'),
    additional_notice_parties: parties,
    preferred: requireBoolean(response, 'preferred'),
    notes: optionalString(response, 'notes'),
    created_at: requireString(response, 'created_at'),
    updated_at: requireString(response, 'updated_at'),
  };
}

const FIRM_CLIENT_STATUSES: readonly FirmClientStatus[] = ['active', 'archived'];

/** One entry of `GET /v1/firm/clients/{id}/cases`: the role, and the case in
 * `GET /v1/cases/{id}`'s own shape. */
function firmClientCaseFromJson(response: DecodedResponse): FirmClientCase {
  const nested = optionalObject(response, 'case');
  if (nested === undefined) {
    throw malformedField(response, 'case', 'object');
  }
  return {
    filing_role: requireChoice(response, 'filing_role', FILING_ROLES),
    case: caseFromJson(nested),
  };
}

/**
 * `firm_client_json`'s exact shape. `name` is required (the server always
 * sends it); the addresses use {@link libraryAddress}, `county` included.
 */
function firmClientFromJson(response: DecodedResponse): FirmClient {
  const residence = optionalObject(response, 'residence_address');
  const mailing = optionalObject(response, 'mailing_address');
  const name = optionalPersonName(response, 'name');
  if (name === undefined) {
    throw malformedField(response, 'name', 'object');
  }
  return definedMembers<FirmClient>({
    id: requireString(response, 'id'),
    status: requireChoice(response, 'status', FIRM_CLIENT_STATUSES),
    name,
    other_names_used: optionalOtherNames(response, 'other_names_used'),
    date_of_birth: optionalString(response, 'date_of_birth'),
    residence_address:
      residence === undefined ? undefined : libraryAddress(response, 'residence_address'),
    mailing_address:
      mailing === undefined ? undefined : libraryAddress(response, 'mailing_address'),
    phone: optionalString(response, 'phone'),
    mobile: optionalString(response, 'mobile'),
    email: optionalString(response, 'email'),
    lead_source: optionalString(response, 'lead_source'),
    referred_by: optionalString(response, 'referred_by'),
    first_retained_at: optionalString(response, 'first_retained_at'),
    tax_id_last_four: optionalString(response, 'tax_id_last_four'),
    merged_into: optionalString(response, 'merged_into'),
    prospect_stage: optionalChoice(response, 'prospect_stage', PROSPECT_STAGES),
    created_at: requireString(response, 'created_at'),
    updated_at: requireString(response, 'updated_at'),
    created_by: requireString(response, 'created_by'),
  });
}

function firmUserFromJson(response: DecodedResponse): FirmUser {
  const status = response.json.status;
  if (typeof status !== 'string' || !(FIRM_USER_STATUSES as readonly string[]).includes(status)) {
    throw malformedField(response, 'status', FIRM_USER_STATUSES.join(' | '));
  }
  return {
    subject: requireString(response, 'subject'),
    email: requireString(response, 'email'),
    firstName: requireString(response, 'firstName'),
    lastName: requireString(response, 'lastName'),
    displayName: requireString(response, 'displayName'),
    role: requireFirmRole(response, 'role'),
    isAdmin: requireBoolean(response, 'isAdmin'),
    accessAllCases: requireBoolean(response, 'accessAllCases'),
    permissions: requirePermissions(response, 'permissions'),
    status: status as FirmUserStatus,
    createdAt: requireString(response, 'createdAt'),
    updatedAt: requireString(response, 'updatedAt'),
    signatureBlock: nullableSignatureBlock(response, 'signatureBlock'),
  };
}

/**
 * The `firm` block of `GET /v1/me`, or `undefined` when the caller is in no
 * firm — absent, not null. See {@link FirmMembership}.
 */
function optionalFirmMembership(response: DecodedResponse): FirmMembership | undefined {
  const nested = optionalObject(response, 'firm');
  if (nested === undefined) return undefined;
  return {
    id: requireString(nested, 'id'),
    name: requireString(nested, 'name'),
    role: requireFirmRole(nested, 'role'),
    // `requireString`, not an optional read, even though either half may be
    // the empty string: `''` is a value the server always SENDS, and a
    // response missing the key entirely is a contract break this package
    // exists to catch. That strictness is why the API emits both keys
    // unconditionally rather than sparsely.
    firstName: requireString(nested, 'firstName'),
    lastName: requireString(nested, 'lastName'),
    displayName: requireString(nested, 'displayName'),
    isAdmin: requireBoolean(nested, 'isAdmin'),
    accessAllCases: requireBoolean(nested, 'accessAllCases'),
    permissions: requirePermissions(nested, 'permissions'),
    ...firmDefaultsFromJson(nested),
    signatureBlock: nullableSignatureBlock(nested, 'signatureBlock'),
  };
}

/** A boolean field that must be present and must be a boolean. */
function requireBoolean(response: DecodedResponse, key: string): boolean {
  const value = response.json[key];
  if (typeof value !== 'boolean') {
    throw malformedField(response, key, 'boolean');
  }
  return value;
}

/**
 * Like {@link requireBoolean}, but JSON `null` is allowed and stays `null` —
 * an unanswered yes/no on a record (`claims_full_fmv` before the election is
 * made), mirrored rather than defaulted to `false`.
 */
function requireNullableBoolean(response: DecodedResponse, key: string): boolean | null {
  const value = response.json[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'boolean') {
    throw malformedField(response, key, 'boolean-or-null');
  }
  return value;
}
