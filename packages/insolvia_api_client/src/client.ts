import {
  ApiException,
  ApiReauthenticationRequiredException,
  ApiUnauthorizedException,
  ApiValidationException,
} from './exceptions.ts';
import * as v from 'valibot';
import {
  vAcceptJobRouteV1CasesCaseIdJobsPostResponse,
  vAddFirmUserV1FirmUsersPostResponse,
  vAddLibraryCreditorV1FirmCreditorsPostResponse,
  vApplyChecklistRouteV1CasesCaseIdDocumentRequestsFromChecklistPostResponse,
  vApproveFilingRouteV1CasesCaseIdFilingApprovalPostResponse,
  vArchiveCaseV1CasesCaseIdArchivedPutResponse,
  vCalculatePlanScenariosV1CasesCaseIdPlanCalculationPostResponse,
  vCancelFilingApprovalV1CasesCaseIdFilingApprovalDeleteResponse,
  vCandidate,
  vCompleteDocumentRouteV1CasesCaseIdDocumentsDocumentIdCompletePostResponse,
  vCopyCaseAsNewV1CasesCaseIdCopyPostResponse,
  vCreateAnswerRouteV1PortalCasesCaseIdAnswersPostResponse,
  vCreateCaseTaskV1CasesCaseIdTasksPostResponse,
  vCreateClientV1FirmClientsPostResponse,
  vCreateDocumentRouteV1CasesCaseIdDocumentsPostResponse,
  vCreateNoteV1CasesCaseIdNotesPostResponse,
  vCreateRequestRouteV1CasesCaseIdDocumentRequestsPostResponse,
  vCreditorMatrixRouteV1CasesCaseIdCreditorMatrixGetResponse,
  vDebtor,
  vDocumentChecklist,
  vDocumentUrlRouteV1CasesCaseIdDocumentsDocumentIdUrlGetResponse,
  vEnrolFilingCredentialV1MeFilingCredentialsPostResponse,
  vEvent,
  vEventList,
  vFilingSetRouteV1CasesCaseIdFilingSetGetResponse,
  vFirmDirectoryV1FirmDirectoryGetResponse,
  vFormPreviewRouteV1CasesCaseIdFormsFormPreviewGetResponse,
  vGetClientV1FirmClientsClientIdGetResponse,
  vGetJobRouteV1CasesCaseIdJobsJobIdGetResponse,
  vHealthHealthGetResponse,
  vGetClientPortalV1FirmClientsClientIdPortalGetResponse,
  vInvitePortalClientV1FirmClientsClientIdPortalInvitationPostResponse,
  vLiensRouteV1CasesCaseIdLiensGetResponse,
  vLinkDebtorClientV1CasesCaseIdDebtorsFilingRoleClientPutResponse,
  vListAnswersV1PortalCasesCaseIdAnswersGetResponse,
  vListAssigneesV1CasesCaseIdAssigneesGetResponse,
  vListCandidatesRouteV1CasesCaseIdExtractionCandidatesGetResponse,
  vListCaseFormsRouteV1CasesCaseIdFormsGetResponse,
  vListCaseTasksV1CasesCaseIdTasksGetResponse,
  vListCasesV1CasesGetResponse,
  vListClientCasesV1FirmClientsClientIdCasesGetResponse,
  vListClientsV1FirmClientsGetResponse,
  vListCourtsV1CourtsGetResponse,
  vListDebtorsV1CasesCaseIdDebtorsGetResponse,
  vListDocumentsRouteV1CasesCaseIdDocumentsGetResponse,
  vListFilingCredentialsV1MeFilingCredentialsGetResponse,
  vListFirmUsersV1FirmUsersGetResponse,
  vListLibraryCreditorsV1FirmCreditorsGetResponse,
  vListMyTasksV1MeTasksGetResponse,
  vListNotesV1CasesCaseIdNotesGetResponse,
  vListPacketsRouteV1CasesCaseIdPacketsGetResponse,
  vListPortalClientsV1CasesCaseIdPortalClientsGetResponse,
  vListRequestsRouteV1CasesCaseIdDocumentRequestsGetResponse,
  vMergeClientV1FirmClientsClientIdMergePostResponse,
  vMintCalendarTokenV1MeCalendarTokenPostResponse,
  vOpenCaseV1CasesPostResponse,
  vPacketUrlRouteV1CasesCaseIdPacketsPacketIdUrlGetResponse,
  vPortalCompleteDocumentRouteV1PortalCasesCaseIdDocumentsDocumentIdCompletePostResponse,
  vPortalCreateDocumentRouteV1PortalCasesCaseIdDocumentsPostResponse,
  vPortalDocumentRequestsRouteV1PortalCasesCaseIdDocumentRequestsGetResponse,
  vPortalMeV1PortalMeGetResponse,
  vPortalCasesV1PortalCasesGetResponse,
  vResendPortalInvitationV1FirmClientsClientIdPortalResendPostResponse,
  vSetPortalVisibilityV1CasesCaseIdPortalClientsClientIdPutResponse,
  vSharePortalLoginV1CasesCaseIdPortalSharedLoginPutResponse,
  vPortalQuestionnaireV1PortalCasesCaseIdQuestionnaireGetResponse,
  vReadCalendarV1CalendarGetResponse,
  vReadCaseSummaryV1CasesCaseIdSummaryGetResponse,
  vReadCaseTaskV1CasesCaseIdTasksTaskIdGetResponse,
  vReadCaseV1CasesCaseIdGetResponse,
  vReadExemptionAnalysisV1CasesCaseIdExemptionAnalysisGetResponse,
  vReadFilingApprovalV1CasesCaseIdFilingApprovalGetResponse,
  vReadFilingAuthorizationV1MeFilingAuthorizationGetResponse,
  vReadFirmV1FirmGetResponse,
  vReadMeV1MeGetResponse,
  vReadMeansTestV1CasesCaseIdMeansTestGetResponse,
  vReadPlanCalculationV1CasesCaseIdPlanCalculationGetResponse,
  vReadQuestionnaireV1FirmQuestionnaireGetResponse,
  vReadStandardsV1CasesCaseIdStandardsGetResponse,
  vReadStatusHistoryV1CasesCaseIdStatusHistoryGetResponse,
  vReplaceNoteV1CasesCaseIdNotesNoteIdPutResponse,
  vResetQuestionnaireV1FirmQuestionnaireDeleteResponse,
  vResolveFilingRouteV1CasesCaseIdFilingsFilingIdResolutionPostResponse,
  vReviewCandidateRouteV1CasesCaseIdExtractionCandidatesCandidateIdReviewPostResponse,
  vRevokePortalClientV1FirmClientsClientIdPortalRevokePostResponse,
  vSaveDebtorV1CasesCaseIdDebtorsFilingRolePutResponse,
  vSaveQuestionnaireV1FirmQuestionnairePutResponse,
  vSetClientStatusV1FirmClientsClientIdStatusPutResponse,
  vSetProspectStageV1FirmClientsClientIdProspectStagePutResponse,
  vSignFilingAuthorizationV1MeFilingAuthorizationPostResponse,
  vSubmitWaitlistV1WaitlistPostResponse,
  vUpdateAnswerV1PortalCasesCaseIdAnswersAnswerIdPutResponse,
  vUpdateCaseTaskV1CasesCaseIdTasksTaskIdPatchResponse,
  vUpdateCaseV1CasesCaseIdPatchResponse,
  vUpdateClientV1FirmClientsClientIdPutResponse,
  vUpdateFirmUserV1FirmUsersSubjectPatchResponse,
  vUpdateFirmV1FirmPatchResponse,
  vUpdateLibraryCreditorV1FirmCreditorsCreditorIdPutResponse,
  vUpdateMeV1MePatchResponse,
  vUpdateRequestRouteV1CasesCaseIdDocumentRequestsRequestIdPatchResponse,
  vWithdrawAnswerV1PortalCasesCaseIdAnswersAnswerIdDeleteResponse,
  vWithdrawFilingAuthorizationV1MeFilingAuthorizationDeleteResponse,
} from './generated/valibot.gen.ts';
import {
  CASE_ENTITY_SCHEMAS,
  caseEntityBodyToJson,
  debtorBodyToJson,
  calendarWindowQuery,
  formPreviewQuery,
  listCasesQuery,
  listMyTasksQuery,
} from './models.ts';
import type {
  AddFirmUserRequest,
  CandidateStatus,
  Case,
  CaseAssignee,
  CaseCollection,
  CaseEntity,
  ClientPortal,
  PortalCase,
  PortalClient,
  PortalMe,
  FirmQuestionnaire,
  PortalQuestionnaire,
  PortalAnswer,
  PortalAnswerValue,
  CreatePortalAnswerRequest,
  SaveFirmQuestionnaireRequest,
  ProspectStage,
  CaseEntityRequest,
  CaseForm,
  FilingApprovalView,
  FilingResolutionRequest,
  FilingSet,
  CaseLiens,
  CaseMeansTest,
  CaseStandards,
  CaseStatusChange,
  CaseSummary,
  ExemptionAnalysis,
  PlanCalculation,
  PlanScenario,
  PlanScenarioRequest,
  CreateCaseRequest,
  CreateDocumentRequest,
  CreateDocumentResult,
  CreditorMatrix,
  Debtor,
  Document,
  DocumentDownload,
  CourtRegistry,
  ExtractionCandidate,
  FilingRole,
  Firm,
  FirmColleague,
  FirmClient,
  FirmClientCase,
  FirmClientDraft,
  FirmClientMerge,
  FirmClientStatus,
  FirmUser,
  FormPreview,
  FormPreviewOptions,
  HealthStatus,
  Job,
  JobKind,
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
  Note,
  NoteRequest,
  OutputOptionsRequest,
  Packet,
  PacketDownload,
  Principal,
  PutDebtorRequest,
  ReviewCandidateRequest,
  ReviewedCandidate,
  Task,
  CreateTaskRequest,
  UpdateCaseChanges,
  UpdateFirmRequest,
  UpdateFirmUserRequest,
  UpdateMeRequest,
  UpdateTaskRequest,
  UploadDocumentOptions,
  WaitlistConfirmation,
  WaitlistSubmission,
} from './models.ts';
// Document request checklists (ADR 0023 PR 5) — their own import, so the
// section reads as one unit.
import type {
  ApplyChecklistResult,
  CaseDocumentRequests,
  CreatePortalDocumentRequest,
  CreatePortalDocumentResult,
  DocumentRequest,
  FirmDocumentChecklist,
  NewChecklistItem,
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
    return decodeExpected(response, 200, vHealthHealthGetResponse);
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
      body: JSON.stringify(submission),
    });
    return decodeExpected(response, 201, vSubmitWaitlistV1WaitlistPostResponse);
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
    return decodeExpected(response, 200, vReadMeV1MeGetResponse);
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 200, vUpdateMeV1MePatchResponse);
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 201, vOpenCaseV1CasesPostResponse);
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
    return decodeExpected(response, 200, vListCasesV1CasesGetResponse);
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
    return decodeExpected(response, 200, vReadCaseV1CasesCaseIdGetResponse);
  }

  /**
   * `PATCH /v1/cases/{caseId}` — change a subset of a case's fields.
   *
   * `changes` may hold any subset of {@link UpdateCaseChanges}; omitted
   * keys mean "leave unchanged" and are never sent (`JSON.stringify` drops
   * an `undefined`; a `null` is sent, and clears). Returns the updated
   * {@link Case} on 200.
   *
   * Like {@link getCase}, a 404 means unknown *or* not-owned; see that method's
   * note.
   */
  async updateCase(caseId: string, changes: UpdateCaseChanges): Promise<Case> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    });
    return decodeExpected(response, 200, vUpdateCaseV1CasesCaseIdPatchResponse);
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
        ...(outputOptions === undefined ? {} : { options: outputOptions }),
      }),
    });
    return decodeExpected(response, 202, vAcceptJobRouteV1CasesCaseIdJobsPostResponse);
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
    return decodeExpected(response, 200, vGetJobRouteV1CasesCaseIdJobsJobIdGetResponse);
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
    const decoded = await decodeExpected(
      response,
      200,
      vListCandidatesRouteV1CasesCaseIdExtractionCandidatesGetResponse,
    );
    return decoded.candidates.map(withLocatorPage);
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
    const decoded = await decodeExpected(
      response,
      200,
      vReviewCandidateRouteV1CasesCaseIdExtractionCandidatesCandidateIdReviewPostResponse,
    );
    return { ...decoded, candidate: withLocatorPage(decoded.candidate) };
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 201, vCreateDocumentRouteV1CasesCaseIdDocumentsPostResponse);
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
    const decoded = await decodeExpected(
      response,
      200,
      vListDocumentsRouteV1CasesCaseIdDocumentsGetResponse,
    );
    return decoded.documents;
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
    return decodeExpected(
      response,
      200,
      vDocumentUrlRouteV1CasesCaseIdDocumentsDocumentIdUrlGetResponse,
    );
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
    const decoded = await decodeExpected(
      response,
      200,
      vCompleteDocumentRouteV1CasesCaseIdDocumentsDocumentIdCompletePostResponse,
    );
    return decoded.document;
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
    return this.#checklistCall('PUT', request);
  }

  /** `DELETE /v1/firm/document-checklist` — back to the shipped default. Idempotent. */
  async resetFirmDocumentChecklist(): Promise<FirmDocumentChecklist> {
    return this.#checklistCall('DELETE');
  }

  async #checklistCall(
    method: 'GET' | 'PUT' | 'DELETE',
    body?: SaveDocumentChecklistRequest,
  ): Promise<FirmDocumentChecklist> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/firm/document-checklist`, {
      method,
      headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return decodeExpected(response, 200, vDocumentChecklist);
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
    return decodeExpected(
      response,
      200,
      vListRequestsRouteV1CasesCaseIdDocumentRequestsGetResponse,
    );
  }

  /** `POST /v1/cases/{caseId}/document-requests` — ask for one more document. 201. */
  async addDocumentRequest(caseId: string, item: NewChecklistItem): Promise<DocumentRequest> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#documentRequestsUrl(caseId), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    return decodeExpected(
      response,
      201,
      vCreateRequestRouteV1CasesCaseIdDocumentRequestsPostResponse,
    );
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
    return decodeExpected(
      response,
      200,
      vApplyChecklistRouteV1CasesCaseIdDocumentRequestsFromChecklistPostResponse,
    );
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
    return decodeExpected(
      response,
      200,
      vUpdateRequestRouteV1CasesCaseIdDocumentRequestsRequestIdPatchResponse,
    );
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
   * `GET /v1/portal/cases/{caseId}/document-requests` — the CLIENT side:
   * what the firm asked this client for on one of their cases, each with
   * their own uploads against it, and the progress. Portal token.
   */
  async getPortalDocumentRequests(caseId: string): Promise<PortalDocumentRequests> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#portalCaseUrl(caseId)}/document-requests`, {
      method: 'GET',
      headers,
    });
    return decodeExpected(
      response,
      200,
      vPortalDocumentRequestsRouteV1PortalCasesCaseIdDocumentRequestsGetResponse,
    );
  }

  /**
   * `POST /v1/portal/cases/{caseId}/documents` — step one of a client's
   * upload, against one request. Prefer {@link uploadPortalDocument}, which
   * runs all three steps for the reason {@link uploadDocument} gives.
   */
  async createPortalDocument(
    caseId: string,
    request: CreatePortalDocumentRequest,
  ): Promise<CreatePortalDocumentResult> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#portalCaseUrl(caseId)}/documents`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: request.requestId,
        fileName: request.fileName,
        contentType: request.contentType,
        byteSize: request.byteSize,
      }),
    });
    return decodeExpected(
      response,
      201,
      vPortalCreateDocumentRouteV1PortalCasesCaseIdDocumentsPostResponse,
    );
  }

  /**
   * `POST /v1/portal/cases/{caseId}/documents/{documentId}/complete` —
   * confirm the PUT; this is what marks the request received. 409 when the
   * bytes never arrived ({@link isUploadIncomplete}).
   */
  async completePortalDocument(caseId: string, documentId: string): Promise<PortalUpload> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#portalCaseUrl(caseId)}/documents/${encodeURIComponent(documentId)}/complete`,
      { method: 'POST', headers },
    );
    const decoded = await decodeExpected(
      response,
      200,
      vPortalCompleteDocumentRouteV1PortalCasesCaseIdDocumentsDocumentIdCompletePostResponse,
    );
    return decoded.document;
  }

  /**
   * A client's upload end to end — create, PUT, complete — exactly as
   * {@link uploadDocument} runs the staff one, and leaving a pending record
   * on a partial failure for the same reason.
   */
  async uploadPortalDocument(
    caseId: string,
    options: UploadPortalDocumentOptions,
  ): Promise<PortalUpload> {
    const created = await this.createPortalDocument(caseId, {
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
    return this.completePortalDocument(caseId, created.document.id);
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
      body: JSON.stringify(debtorBodyToJson(debtor)),
    });
    return decodeExpected(
      response,
      [200, 201],
      vSaveDebtorV1CasesCaseIdDebtorsFilingRolePutResponse,
    );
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
    const decoded = await decodeExpected(
      response,
      200,
      vListDebtorsV1CasesCaseIdDebtorsGetResponse,
    );
    return decoded.debtors;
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
    return decodeExpected(
      response,
      [200, 201],
      vLinkDebtorClientV1CasesCaseIdDebtorsFilingRoleClientPutResponse,
    );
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
    return decodeExpected(response, 200, vDebtor);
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
      body: JSON.stringify(caseEntityBodyToJson(request)),
    });
    return decodeExpected(response, 201, CASE_ENTITY_SCHEMAS[collection].entity);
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
    return decodeExpected(response, 200, CASE_ENTITY_SCHEMAS[collection].list);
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
    return decodeExpected(response, 200, CASE_ENTITY_SCHEMAS[collection].entity);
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
        body: JSON.stringify(caseEntityBodyToJson(request)),
      },
    );
    return decodeExpected(response, 200, CASE_ENTITY_SCHEMAS[collection].entity);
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
        body: JSON.stringify(note),
      },
    );
    return decodeExpected(response, 201, vCreateNoteV1CasesCaseIdNotesPostResponse);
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
    const decoded = await decodeExpected(response, 200, vListNotesV1CasesCaseIdNotesGetResponse);
    return decoded.notes;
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
        body: JSON.stringify(note),
      },
    );
    return decodeExpected(response, 200, vReplaceNoteV1CasesCaseIdNotesNoteIdPutResponse);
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
    return decodeExpected(
      response,
      200,
      vCreditorMatrixRouteV1CasesCaseIdCreditorMatrixGetResponse,
    );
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
    return decodeExpected(response, 200, vReadCaseSummaryV1CasesCaseIdSummaryGetResponse);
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
    return decodeExpected(response, 200, vLiensRouteV1CasesCaseIdLiensGetResponse);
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
    return decodeExpected(
      response,
      200,
      vReadExemptionAnalysisV1CasesCaseIdExemptionAnalysisGetResponse,
    );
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
    return decodeExpected(response, 200, vReadStandardsV1CasesCaseIdStandardsGetResponse);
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
    return decodeExpected(response, 200, vReadMeansTestV1CasesCaseIdMeansTestGetResponse);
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
    return decodeExpected(
      response,
      200,
      vReadPlanCalculationV1CasesCaseIdPlanCalculationGetResponse,
    );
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
            ...scenario,
            plan: caseEntityBodyToJson(scenario.plan ?? {}),
          })),
        }),
      },
    );
    const decoded = await decodeExpected(
      response,
      200,
      vCalculatePlanScenariosV1CasesCaseIdPlanCalculationPostResponse,
    );
    return decoded.scenarios;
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
    const decoded = await decodeExpected(
      response,
      200,
      vListPacketsRouteV1CasesCaseIdPacketsGetResponse,
    );
    return decoded.packets;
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
    return decodeExpected(response, 200, vPacketUrlRouteV1CasesCaseIdPacketsPacketIdUrlGetResponse);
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
    const decoded = await decodeExpected(
      response,
      200,
      vListCaseFormsRouteV1CasesCaseIdFormsGetResponse,
    );
    return decoded.forms;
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
    return decodeExpected(response, 200, vFilingSetRouteV1CasesCaseIdFilingSetGetResponse);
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
    return decodeExpected(response, 200, vReadFilingApprovalV1CasesCaseIdFilingApprovalGetResponse);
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
    return decodeExpected(
      response,
      201,
      vApproveFilingRouteV1CasesCaseIdFilingApprovalPostResponse,
    );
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
    return decodeExpected(
      response,
      200,
      vCancelFilingApprovalV1CasesCaseIdFilingApprovalDeleteResponse,
    );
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
    const body = { ...resolution, docket_checked: true };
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
    return decodeExpected(
      response,
      200,
      vResolveFilingRouteV1CasesCaseIdFilingsFilingIdResolutionPostResponse,
    );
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
    return decodeExpected(response, 200, vFormPreviewRouteV1CasesCaseIdFormsFormPreviewGetResponse);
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
    return decodeExpected(response, 200, vReadFirmV1FirmGetResponse);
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 200, vUpdateFirmV1FirmPatchResponse);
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
    return decodeExpected(response, 200, vReadQuestionnaireV1FirmQuestionnaireGetResponse);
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 200, vSaveQuestionnaireV1FirmQuestionnairePutResponse);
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
    return decodeExpected(response, 200, vResetQuestionnaireV1FirmQuestionnaireDeleteResponse);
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
    const decoded = await decodeExpected(response, 200, vFirmDirectoryV1FirmDirectoryGetResponse);
    return decoded.people;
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
    return decodeExpected(response, 200, vListCourtsV1CourtsGetResponse);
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
    const decoded = await decodeExpected(response, 200, vListFirmUsersV1FirmUsersGetResponse);
    return decoded.users;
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 201, vAddFirmUserV1FirmUsersPostResponse);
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 200, vUpdateFirmUserV1FirmUsersSubjectPatchResponse);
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
   * `GET /v1/cases/{caseId}/portal/clients` — each debtor of the case, with
   * the client record it names, that client's portal login (`null` if never
   * invited) and the per-case facts: hidden, shared login (#501).
   *
   * Needs `client_portal` at `view_only` — hidden by default for every role.
   */
  async listPortalClients(caseId: string): Promise<readonly PortalClient[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/portal/clients`,
      { method: 'GET', headers },
    );
    const decoded = await decodeExpected(
      response,
      200,
      vListPortalClientsV1CasesCaseIdPortalClientsGetResponse,
    );
    return decoded.clients;
  }

  /**
   * `PUT /v1/cases/{caseId}/portal/clients/{clientId}` — hide this case from
   * a client's portal, or show it again. The client must be a debtor on it.
   */
  async setPortalCaseHidden(caseId: string, clientId: string, hidden: boolean): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/portal/clients/${encodeURIComponent(clientId)}`,
      {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ hidden }),
      },
    );
    await decodeExpected(
      response,
      200,
      vSetPortalVisibilityV1CasesCaseIdPortalClientsClientIdPutResponse,
    );
  }

  /**
   * `PUT /v1/cases/{caseId}/portal/shared-login` — on a joint case, this
   * client's login answers for both debtors. A **409** means the client has
   * no live access, or the other debtor has access of their own.
   */
  async sharePortalLogin(caseId: string, clientId: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/portal/shared-login`,
      {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId }),
      },
    );
    await decodeExpected(response, 200, vSharePortalLoginV1CasesCaseIdPortalSharedLoginPutResponse);
  }

  /** `DELETE /v1/cases/{caseId}/portal/shared-login` — end the case's shared login. */
  async unsharePortalLogin(caseId: string): Promise<void> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(
      `${this.#baseUrl}/v1/cases/${encodeURIComponent(caseId)}/portal/shared-login`,
      { method: 'DELETE', headers },
    );
    await expectNoContent(response, 204);
  }

  /**
   * `GET /v1/firm/clients/{clientId}/portal` — the client's portal login,
   * `portal: null` before the first invitation. Needs `client_portal` at
   * `view_only` and `clients` at `view_only`.
   */
  async getClientPortal(clientId: string): Promise<ClientPortal> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#clientPortalUrl(clientId), {
      method: 'GET',
      headers,
    });
    return decodeExpected(response, 200, vGetClientPortalV1FirmClientsClientIdPortalGetResponse);
  }

  /**
   * `POST /v1/firm/clients/{clientId}/portal/invitation` — invite a firm
   * client to the portal, at the email on their record (#501). Cognito mails
   * the temporary password; the API mails the context, and neither passes
   * through here.
   *
   * Throws {@link ApiException} with status **409** when the client already
   * has live access, or the address belongs to another login. Needs
   * `client_portal` at `add_edit` and `clients` at `view_only`.
   */
  async invitePortalClient(clientId: string): Promise<ClientPortal> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#clientPortalUrl(clientId)}/invitation`, {
      method: 'POST',
      headers,
    });
    return decodeExpected(
      response,
      201,
      vInvitePortalClientV1FirmClientsClientIdPortalInvitationPostResponse,
    );
  }

  /**
   * `POST /v1/firm/clients/{clientId}/portal/resend` — re-send an invitation
   * that has not been used yet. A **409** means the client has already used
   * the portal.
   */
  async resendPortalInvitation(clientId: string): Promise<ClientPortal> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#clientPortalUrl(clientId)}/resend`, {
      method: 'POST',
      headers,
    });
    return decodeExpected(
      response,
      200,
      vResendPortalInvitationV1FirmClientsClientIdPortalResendPostResponse,
    );
  }

  /**
   * `POST /v1/firm/clients/{clientId}/portal/revoke` — withdraw a client's
   * access to every case. Answers the login, now `revoked`.
   */
  async revokePortalClient(clientId: string): Promise<ClientPortal> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#clientPortalUrl(clientId)}/revoke`, {
      method: 'POST',
      headers,
    });
    return decodeExpected(
      response,
      200,
      vRevokePortalClientV1FirmClientsClientIdPortalRevokePostResponse,
    );
  }

  /**
   * `GET /v1/portal/me` — the CLIENT side (ADR 0023). Construct the client
   * with the PORTAL session's token for this one: a staff token answers
   * **401** here, and a portal token answers 401 on every staff method.
   * A **403** means the signed-in person has no live portal access.
   */
  async getPortalMe(): Promise<PortalMe> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/portal/me`, {
      method: 'GET',
      headers,
    });
    return decodeExpected(response, 200, vPortalMeV1PortalMeGetResponse);
  }

  /**
   * `GET /v1/portal/cases` — the signed-in client's cases (#501): every case
   * whose debtor names their client record, minus those the firm hid. Every
   * other portal call takes one of these ids; another id is a 404.
   */
  async listPortalCases(): Promise<readonly PortalCase[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#baseUrl}/v1/portal/cases`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(response, 200, vPortalCasesV1PortalCasesGetResponse);
    return decoded.cases;
  }

  /**
   * `GET /v1/portal/cases/{caseId}/questionnaire` — the CLIENT side (ADR
   * 0023 PR 3): the sections this client's firm shows them, in order, each
   * with the instructions in force. A section the firm switched off is
   * absent. Portal token, like {@link getPortalMe}.
   */
  async getPortalQuestionnaire(caseId: string): Promise<PortalQuestionnaire> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#portalCaseUrl(caseId)}/questionnaire`, {
      method: 'GET',
      headers,
    });
    return decodeExpected(
      response,
      200,
      vPortalQuestionnaireV1PortalCasesCaseIdQuestionnaireGetResponse,
    );
  }

  /**
   * `GET /v1/portal/cases/{caseId}/answers` — the CLIENT's own answers on
   * one case, every status: the questionnaire's resume state (ADR 0023 PR
   * 4). Only this client's, and only in sections the firm still shows.
   * Portal token, like {@link getPortalMe}.
   */
  async listPortalAnswers(caseId: string): Promise<readonly PortalAnswer[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#portalCaseUrl(caseId)}/answers`, {
      method: 'GET',
      headers,
    });
    const decoded = await decodeExpected(
      response,
      200,
      vListAnswersV1PortalCasesCaseIdAnswersGetResponse,
    );
    return decoded.answers;
  }

  /**
   * `POST /v1/portal/cases/{caseId}/answers` — answer one question. The answer is a
   * candidate in the firm's review queue, never case data. Throws
   * {@link ApiValidationException} on a 400, keyed `value.<input key>`,
   * `questionId` (not in this client's questionnaire — including a section
   * the firm switched off) or `filingRole`; a plain {@link ApiException}
   * with 409 when a one-answer question already has a pending answer
   * (change that one with {@link updatePortalAnswer}).
   */
  async createPortalAnswer(
    caseId: string,
    request: CreatePortalAnswerRequest,
  ): Promise<PortalAnswer> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(`${this.#portalCaseUrl(caseId)}/answers`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 201, vCreateAnswerRouteV1PortalCasesCaseIdAnswersPostResponse);
  }

  /**
   * `PUT /v1/portal/cases/{caseId}/answers/{answerId}` — change a PENDING
   * answer's value.
   * 409 once the firm has reviewed it (a change is then a new answer); 404
   * for anything that is not this client's own.
   */
  async updatePortalAnswer(
    caseId: string,
    answerId: string,
    value: PortalAnswerValue,
  ): Promise<PortalAnswer> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#portalAnswerUrl(caseId, answerId), {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    return decodeExpected(
      response,
      200,
      vUpdateAnswerV1PortalCasesCaseIdAnswersAnswerIdPutResponse,
    );
  }

  /**
   * `DELETE /v1/portal/cases/{caseId}/answers/{answerId}` — withdraw a
   * PENDING answer. The
   * row is kept, `withdrawn`; 409 once reviewed, 404 if not this client's.
   */
  async withdrawPortalAnswer(caseId: string, answerId: string): Promise<PortalAnswer> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#portalAnswerUrl(caseId, answerId), {
      method: 'DELETE',
      headers,
    });
    return decodeExpected(
      response,
      200,
      vWithdrawAnswerV1PortalCasesCaseIdAnswersAnswerIdDeleteResponse,
    );
  }

  /** `/v1/portal/cases/{caseId}`, with the id encoded once. */
  #portalCaseUrl(caseId: string): string {
    return `${this.#baseUrl}/v1/portal/cases/${encodeURIComponent(caseId)}`;
  }

  /** `/v1/portal/cases/{caseId}/answers/{answerId}`, each segment encoded once. */
  #portalAnswerUrl(caseId: string, answerId: string): string {
    return `${this.#portalCaseUrl(caseId)}/answers/${encodeURIComponent(answerId)}`;
  }

  /** `/v1/firm/clients/{clientId}/portal`, with the id encoded once. */
  #clientPortalUrl(clientId: string): string {
    return `${this.#baseUrl}/v1/firm/clients/${encodeURIComponent(clientId)}/portal`;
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
    const decoded = await decodeExpected(
      response,
      200,
      vListLibraryCreditorsV1FirmCreditorsGetResponse,
    );
    return decoded.creditors;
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
      body: JSON.stringify(caseEntityBodyToJson(draft)),
    });
    return decodeExpected(response, 201, vAddLibraryCreditorV1FirmCreditorsPostResponse);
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
      body: JSON.stringify(caseEntityBodyToJson(draft)),
    });
    return decodeExpected(
      response,
      200,
      vUpdateLibraryCreditorV1FirmCreditorsCreditorIdPutResponse,
    );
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
    const decoded = await decodeExpected(
      response,
      200,
      vListFilingCredentialsV1MeFilingCredentialsGetResponse,
    );
    return decoded.credentials;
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
    const response = await this.#fetch(`${this.#baseUrl}/v1/me/filing-credentials`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(enrolment),
    });
    return decodeExpected(response, 201, vEnrolFilingCredentialV1MeFilingCredentialsPostResponse);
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
    return decodeExpected(
      response,
      200,
      vReadFilingAuthorizationV1MeFilingAuthorizationGetResponse,
    );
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
    return decodeExpected(
      response,
      201,
      vSignFilingAuthorizationV1MeFilingAuthorizationPostResponse,
    );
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
    return (
      await decodeExpected(
        response,
        200,
        vWithdrawFilingAuthorizationV1MeFilingAuthorizationDeleteResponse,
      )
    ).credentials_revoked;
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
    const decoded = await decodeExpected(response, 200, vListClientsV1FirmClientsGetResponse);
    return decoded.clients;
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
      body: JSON.stringify({ name: {}, ...caseEntityBodyToJson(draft) }),
    });
    return decodeExpected(response, 201, vCreateClientV1FirmClientsPostResponse);
  }

  /**
   * `GET /v1/firm/clients/{id}` — one client. A 404 means the id is not in
   * the caller's firm or does not exist — deliberately indistinguishable.
   */
  async getFirmClient(id: string): Promise<FirmClient> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#firmClientUrl(id), { method: 'GET', headers });
    return decodeExpected(response, 200, vGetClientV1FirmClientsClientIdGetResponse);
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
      body: JSON.stringify({ name: {}, ...caseEntityBodyToJson(draft) }),
    });
    return decodeExpected(response, 200, vUpdateClientV1FirmClientsClientIdPutResponse);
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
    return decodeExpected(
      response,
      200,
      vSetProspectStageV1FirmClientsClientIdProspectStagePutResponse,
    );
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
    return decodeExpected(response, 200, vSetClientStatusV1FirmClientsClientIdStatusPutResponse);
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
    const decoded = await decodeExpected(
      response,
      200,
      vListClientCasesV1FirmClientsClientIdCasesGetResponse,
    );
    return decoded.cases;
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
    return decodeExpected(response, 200, vMergeClientV1FirmClientsClientIdMergePostResponse);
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
    const decoded = await decodeExpected(response, 200, vEventList);
    return decoded.events;
  }

  async #addEvent(caseId: string | null, draft: CalendarEventDraft): Promise<CalendarEvent> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#eventsUrl(caseId), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
    });
    return decodeExpected(response, 201, vEvent);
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
      body: JSON.stringify(draft),
    });
    return decodeExpected(response, 200, vEvent);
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
    return decodeExpected(response, 200, vEvent);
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
    return decodeExpected(response, 200, vReadCalendarV1CalendarGetResponse);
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
    const decoded = await decodeExpected(
      response,
      201,
      vMintCalendarTokenV1MeCalendarTokenPostResponse,
    );
    return { ...decoded, feedUrl: `${this.#baseUrl}${decoded.feedPath}` };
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
    const decoded = await decodeExpected(
      response,
      200,
      vReadStatusHistoryV1CasesCaseIdStatusHistoryGetResponse,
    );
    return decoded.history;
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
    return decodeExpected(response, 200, vArchiveCaseV1CasesCaseIdArchivedPutResponse);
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
    return decodeExpected(response, 201, vCopyCaseAsNewV1CasesCaseIdCopyPostResponse);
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
    const decoded = await decodeExpected(
      response,
      200,
      vListAssigneesV1CasesCaseIdAssigneesGetResponse,
    );
    return decoded.assignees;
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 201, vCreateCaseTaskV1CasesCaseIdTasksPostResponse);
  }

  /**
   * `GET /v1/cases/{caseId}/tasks` — every task of one case, in the order
   * they were added (a schedule's own order, not a worklist's — see
   * {@link listMyTasks} for the one that sorts by due date).
   */
  async listTasks(caseId: string): Promise<readonly Task[]> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#tasksUrl(caseId), { method: 'GET', headers });
    const decoded = await decodeExpected(
      response,
      200,
      vListCaseTasksV1CasesCaseIdTasksGetResponse,
    );
    return decoded.tasks;
  }

  /** `GET /v1/cases/{caseId}/tasks/{taskId}` — one task. 404 if it, its case, or the case's firm is not the caller's. */
  async getTask(caseId: string, taskId: string): Promise<Task> {
    const headers = await this.#protectedHeaders();
    const response = await this.#fetch(this.#taskUrl(caseId, taskId), {
      method: 'GET',
      headers,
    });
    return decodeExpected(response, 200, vReadCaseTaskV1CasesCaseIdTasksTaskIdGetResponse);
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
      body: JSON.stringify(request),
    });
    return decodeExpected(response, 200, vUpdateCaseTaskV1CasesCaseIdTasksTaskIdPatchResponse);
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
    const decoded = await decodeExpected(response, 200, vListMyTasksV1MeTasksGetResponse);
    return decoded.tasks;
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
 * Reads `response` when its status is one of `expected`, and validates the
 * body against `schema` — the generated validator for that operation's
 * success response in services/api's OpenAPI spec. Otherwise maps the
 * failure to a typed exception.
 *
 * The statuses are ENUMERATED rather than matched as a range. "Any 2xx" would
 * accept a 204 or a 202 that some proxy produced without ever reaching the
 * endpoint, and the failure would then surface as a malformed body rather than
 * as the unexpected status it is.
 *
 * A body that is not what the spec says is an {@link ApiException} naming the
 * path and the expected type — never the value, which may be case data.
 */
async function decodeExpected<S extends v.GenericSchema>(
  response: Response,
  expected: number | readonly number[],
  schema: S,
): Promise<v.InferOutput<S>> {
  // Read once, as text: the raw body has to survive onto the exception, and
  // a response body can only be consumed a single time.
  const body = await response.text();
  const statusCode = response.status;
  if (!(typeof expected === 'number' ? [expected] : expected).includes(statusCode)) {
    throw errorFor(statusCode, body);
  }
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new ApiException({ statusCode, body, message: 'response body was not valid JSON' });
  }
  const result = v.safeParse(schema, json);
  if (!result.success) {
    const issue = result.issues[0];
    const path = v.getDotPath(issue) ?? '(body)';
    throw new ApiException({
      statusCode,
      body,
      message: `response body did not match the API spec at "${path}": expected ${issue.expected ?? issue.kind}`,
    });
  }
  return result.output;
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

/** {@link ExtractionCandidate.locatorPage}: the page a locator names, when it names one. */
function withLocatorPage(candidate: v.InferOutput<typeof vCandidate>): ExtractionCandidate {
  const page = candidate.locator?.page;
  return typeof page === 'number' ? { ...candidate, locatorPage: page } : candidate;
}
