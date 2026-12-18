import * as v from 'valibot';
import * as V from './generated/valibot.gen.ts';
import {
  UNSECURED_SOURCES,
  CANDIDATE_STATUSES,
  CASE_CHAPTERS,
  CASE_STATUSES,
  CLIENT_ROLES,
  COUNSELING_EXEMPTIONS,
  COUNSELING_STATUSES,
  DOCUMENT_CHANNELS,
  DOCUMENT_REQUEST_STATUSES,
  DOCUMENT_STATUSES,
  EXEMPTION_SETS,
  FILING_ROLES,
  FIRM_CLIENT_STATUSES,
  FIRM_FEATURES,
  FIRM_ROLES,
  FIRM_STATUSES,
  FIRM_USER_STATUSES,
  INCOME_COLUMNS,
  JOB_KINDS,
  JOB_STATUSES,
  MARITAL_FILING_STATUSES,
  MEANS_TEST_FORMS,
  MEANS_TEST_OUTCOMES,
  PERMISSION_LEVELS,
  PLAN_CLASSES,
  PORTAL_CLIENT_STATUSES,
  PORTAL_INPUT_TYPES,
  PRESUMPTION_EXEMPTIONS,
  PROSPECT_STAGES,
  PROVENANCE_SOURCES,
  QUESTIONNAIRE_SECTION_IDS,
  TAX_ID_KINDS,
  VENUE_BASES,
} from './enums.ts';

export {
  FILING_CREDENTIAL_STATUSES,
  UNSECURED_SOURCES,
  CANDIDATE_STATUSES,
  CASE_CHAPTERS,
  CASE_STATUSES,
  CLIENT_ROLES,
  COUNSELING_EXEMPTIONS,
  COUNSELING_STATUSES,
  DOCUMENT_CHANNELS,
  DOCUMENT_REQUEST_STATUSES,
  DOCUMENT_STATUSES,
  EXEMPTION_SETS,
  FILING_ROLES,
  FIRM_CLIENT_STATUSES,
  FIRM_FEATURES,
  FIRM_ROLES,
  FIRM_STATUSES,
  FIRM_USER_STATUSES,
  INCOME_COLUMNS,
  JOB_KINDS,
  JOB_STATUSES,
  MARITAL_FILING_STATUSES,
  MEANS_TEST_FORMS,
  MEANS_TEST_OUTCOMES,
  PERMISSION_LEVELS,
  PLAN_CLASSES,
  PORTAL_CLIENT_STATUSES,
  PORTAL_INPUT_TYPES,
  PRESUMPTION_EXEMPTIONS,
  PROSPECT_STAGES,
  PROVENANCE_SOURCES,
  QUESTIONNAIRE_SECTION_IDS,
  TAX_ID_KINDS,
  VENUE_BASES,
} from './enums.ts';

/**
 * A generated object type without the `[key: string]: unknown` that valibot
 * adds for a model that allows extra keys (`objectWithRest`). The extra keys
 * still pass through at runtime; dropping the index signature keeps `keyof`
 * meaningful and a misspelt property a compile error.
 */
type Known<T> = { [K in keyof T as string extends K ? never : K]: T[K] };
type Out<S extends v.GenericSchema> = Known<v.InferOutput<S>>;
/** Request bodies accept readonly arrays: the client only serialises them. */
type ReadonlyArrays<T> = T extends readonly (infer E)[]
  ? readonly ReadonlyArrays<E>[]
  : T extends object
    ? { [K in keyof T]: ReadonlyArrays<T[K]> }
    : T;
type In<S extends v.GenericSchema> = ReadonlyArrays<Known<v.InferInput<S>>>;

// Every wire type is derived from its generated validator (src/generated/,
// from services/api/openapi.json): what the client checks at runtime is, by
// construction, what the type says. Request bodies take the validator's
// input type, responses its output.

// Request/response models mirroring the Insolvia API's exact JSON contract.
//
// Field names match the wire format (camelCase, e.g. `currentSoftware`,
// `submittedAt`) as produced by `services/api` — index.ts names the files
// these mirror. The tests in this package pin that contract; change these
// models only together with the API.
//
// The wire shape *is* the type, so request bodies go out as given:
// `JSON.stringify` drops an `undefined` member, which is how an absent
// optional field stays absent. The few real transforms (pruning, the tax id)
// are the `…BodyToJson` functions further down.

/**
 * The `GET /health` response:
 * `{"status", "service", "version", "environment"}`.
 */
export type HealthStatus = Out<typeof V.vHealth>;

/**
 * The `GET /v1/me` 200 response: the signed-in caller's identity, derived
 * purely from claims the access token already proved. The API makes no call
 * to Cognito to build it.
 *
 * **The body is camelCase, like every other endpoint** — `{"subject",
 * "username", "clientId", "scopes", "expiresAt"}`, matching `submittedAt` on
 * the waitlist route. The underlying JWT claims are snake_case (`client_id`,
 * `exp`), and the API translates at its edge rather than leaking claim
 * spelling into its own wire format. Models here mirror that wire exactly and
 * never translate again, so this file shows what actually goes over the
 * socket.
 *
 * **There is no email.** The Cognito pool sets
 * `username_attributes = ["email"]`, so an access token's `username` claim is
 * a pool-generated UUID and no address appears in any access-token claim.
 * Treat {@link username} as an opaque correlation id — never render it as an
 * email address. The app displays the address from the ID token it holds.
 */
export type Principal = Out<typeof V.vMe>;

/**
 * A feature the firm grants access to, per user. The list is Insolvia's, not
 * a general RBAC vocabulary — adding one is a server change.
 */
export type FirmFeature = (typeof FIRM_FEATURES)[number];

/**
 * How much of a feature a firm user may reach. Ordered weakest to strongest:
 * `add_edit` satisfies anything `view_only` does.
 */
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];

/** A firm user's job title. Drives server-side DEFAULTS and decides nothing. */
export type FirmRole = (typeof FIRM_ROLES)[number];

/** Whether a firm user's account is usable. */
export type FirmUserStatus = (typeof FIRM_USER_STATUSES)[number];

/**
 * The caller's own firm and standing in it — the `firm` block of `GET /v1/me`.
 *
 * **Absent, not null, when the caller is in no firm.** A person can sign in
 * before anyone adds them to a firm; every other endpoint answers 403 for
 * them, and this is the one place that says so as an answer rather than an
 * error. `undefined` here is the state a client should render as "ask your
 * firm's administrator to add you", never as a failure.
 */
export type FirmMembership = Out<typeof V.vMeFirm>;

/**
 * What the firm prints at the top of a letter and on the signer block's firm
 * lines (issue #360). Snake_case inside, like every case-domain body: the
 * address IS the case domain's {@link Address}, and the block is copied onto
 * a {@link FilingProfessionalBody} by key.
 */
export type Letterhead = Out<typeof V.vLetterhead>;

/**
 * An attorney's standing signature block (issue #360) — exactly the
 * {@link FilingProfessionalBody} keys that do not change from case to case,
 * so the petition screen's "use firm default" spreads it onto the record
 * without a mapping. The name is not here: it is the firm user's own.
 */
export type SignatureBlock = Out<typeof V.vSignatureBlock>;

/** Weakest to strongest. `permits` compares by position. */
const PERMISSION_ORDER: readonly PermissionLevel[] = ['hidden', 'view_only', 'add_edit'];

/**
 * Whether `held` is enough for `required`.
 *
 * Exists so no caller writes `permissions.documents === 'add_edit'` and
 * thereby treats an `add_edit` holder as unable to view. It is a client-side
 * CONVENIENCE and never a control: the server decides, and a client that
 * showed a button it should not have gets a 403 rather than access.
 */
export function permits(held: PermissionLevel, required: PermissionLevel): boolean {
  return PERMISSION_ORDER.indexOf(held) >= PERMISSION_ORDER.indexOf(required);
}

/**
 * The `PATCH /v1/me` request body — your own name, and nothing else.
 *
 * Two optional fields where {@link UpdateFirmUserRequest} has six, and the
 * narrowness is the contract: everything else on the record is an
 * administrator's statement about you (role, permissions, status — sent
 * through {@link InsolviaApiClient.updateFirmUser}), and email is a pool fact
 * neither endpoint accepts.
 *
 * **Both halves are optional, but the server refuses a body with neither.**
 * Either alone is a legitimate edit: a row whose halves were derived from a
 * pre-split display name often has a correct first name and an empty surname,
 * and making that person retype both would be rude.
 *
 * `displayName` is deliberately absent — it is derived on the way out, so
 * there is nothing here to write it with.
 */
export type UpdateMeRequest = In<typeof V.vMeUpdate>;

/**
 * Whether the firm may be used at all. Reading `suspended` through this
 * client is nearly hypothetical: accessor resolution refuses every member of
 * a suspended firm, so the routes that return a {@link Firm} answer 403
 * before they could say it.
 */
export type FirmStatus = (typeof FIRM_STATUSES)[number];

/**
 * The firm's own record — `GET /v1/firm` and `PATCH /v1/firm`, for the firm's
 * administrators.
 *
 * Thinner than what the ADMIN portal sees, deliberately: the provenance
 * fields (`createdBy`, `createdByEmail`) name the Insolvia staff member who
 * provisioned the firm, and a staff identity is not something a tenant
 * response carries.
 */
export type Firm = Out<typeof V.vFirm>;

/**
 * The `PATCH /v1/firm` request body — the name, the defaults and the
 * letterhead (issue #360), each optional; an empty body is a 400.
 *
 * `defaultCourt` and `defaultDivision` are read as a PAIR by the server:
 * send both codes to set, both `null` to clear. `null` on any default
 * clears it; omitted leaves it alone.
 *
 * **`status` is absent on purpose and never joins.** Suspend/reactivate is
 * Insolvia's own operation, on the admin portal: a firm suspending itself
 * would be a lockout with no self-service recovery, because self-signup is
 * off and a suspended firm's members — the caller included — are refused
 * everywhere.
 */
export type UpdateFirmRequest = In<typeof V.vFirmUpdate>;

/**
 * The court registry — `GET /v1/courts` (issue #360): the districts and
 * divisions a case may name, from the `courts/us-bankruptcy` series the API
 * ships (ADR 0014, ADR 0024). Read-only; every member of a firm may read it.
 */
export type CourtRegistry = Out<typeof V.vCourtsRelease>;

export type CourtDistrict = Out<typeof V.vDistrict>;

export type CourtDivision = Out<typeof V.vDivision>;

/**
 * A colleague as `GET /v1/firm/directory` returns them — three fields, for
 * every member of the firm.
 *
 * Deliberately thinner than {@link FirmUser}. It exists so a subject
 * ({@link Case.createdBy}, an assignee) can be rendered as a name, and that
 * need does not extend to a colleague's email address or permission map.
 */
export type FirmColleague = Out<typeof V.vColleague>;

/**
 * A firm user as `GET /v1/firm/users` returns them — the whole record, for
 * administrators only.
 *
 * `permissions` here is the STORED map, unlike {@link FirmMembership}'s: an
 * administrator editing somebody's record needs to see the stored value and
 * the admin override as two separate facts, or turning off `isAdmin` looks
 * like it grants nothing back.
 */
export type FirmUser = Out<typeof V.vFirmUser>;

/**
 * The `POST /v1/firm/users` request body.
 *
 * `permissions` is MERGED over the role's defaults rather than replacing them,
 * so sending one feature does not silently revoke the rest. That is the
 * opposite of {@link UpdateFirmUserRequest}, and both are the server's
 * behaviour rather than this client's.
 */
export type AddFirmUserRequest = In<typeof V.vFirmUserCreation>;

/**
 * The `PATCH /v1/firm/users/{subject}` request body. Every field optional;
 * an empty body is a 400 rather than a no-op.
 *
 * **`permissions` REPLACES the stored map**, unlike
 * {@link AddFirmUserRequest}'s. A merging PATCH could only ever grant — there
 * would be no way to express "take documents away" — so send the map you want.
 *
 * **`email` is absent on purpose.** The address is the one Cognito
 * authenticates and sends to; changing it in our store alone would leave two
 * systems disagreeing about who somebody is.
 */
export type UpdateFirmUserRequest = In<typeof V.vFirmUserUpdate>;

/**
 * One of the caller's own CM/ECF credentials in the vault (ADR 0024,
 * guardrail 3) — `GET /v1/me/filing-credentials`, gated by
 * `electronic_filing`. THE STATUS VIEW, and all a client ever receives: no
 * password, no TOTP seed, nothing sealed. Snake_case, as
 * `insolvia_core.filing_credentials.credential_json` writes it.
 */
export type FilingCredential = Out<typeof V.vFilingCredential>;

/**
 * The filing authorization's text as it ships (ADR 0024, guardrail 2):
 * render `text` exactly, and sign by posting back `version` and `digest` —
 * the server refuses any other pair, so a stale screen cannot sign a text
 * the attorney never saw.
 */
export type FilingAuthorizationText = Out<typeof V.vAuthorizationText>;

/** The caller's signature, as `GET /v1/me/filing-authorization` shows it. */
export type FilingAuthorizationSignature = Out<typeof V.vAuthorizationSignature>;

/**
 * `GET`/`POST /v1/me/filing-authorization` — the text, and the caller's
 * signature over it. `current` is false with no signature, and false with a
 * signature over an OLDER text version (`signature.text_version !==
 * current_version`): a new version invalidates older signatures, and nothing
 * can be enrolled or filed until it is signed. Snake_case, as
 * `insolvia_core.filing_authorization.authorization_json` writes it.
 */
export type FilingAuthorizationStatus = Out<typeof V.vFilingAuthorization>;

/**
 * The `POST /v1/me/filing-credentials` body. The ONE place the password and
 * TOTP seed cross a client, sealed on arrival and never echoed back.
 */
export type FilingCredentialEnrolment = In<typeof V.vFilingCredentialEnrolmentWritable>;

/**
 * A firm's reusable creditor (issue 13.9 / #350) — `/v1/firm/creditors`, gated
 * by the `creditor_library` feature.
 *
 * **Snake_case, unlike every other type on this page.** Every other
 * firm-domain response (`Firm`, `FirmUser`) is camelCase because `firm.py`
 * invented its own field names; this one reuses `claims.py`'s `NoticeParty`
 * and the case domain's `Address` verbatim (the issue specifies "the same
 * shape `claim.notice_parties` uses"), so the wire follows the case domain's
 * snake_case rather than adding a second, camelCase copy of the same fields.
 */
export type LibraryCreditor = Out<typeof V.vLibraryCreditor>;

/**
 * The `POST` / `PUT /v1/firm/creditors/{id}` request body — a WHOLE record,
 * never a partial PATCH. `insolvia_core.library_creditors` owns why: every
 * field is edited together on one form, and `notes` must be able to become
 * empty again, which "omitted means unchanged" cannot express for the same
 * field that also needs "omitted means clear it".
 */
export type LibraryCreditorDraft = In<typeof V.vLibraryCreditorSave>;

// ---------------------------------------------------------------------------
// The firm's client directory (ADR 0022) — mirrors insolvia_core/firm_clients.py
// (`firm_client_json`, `parse_firm_client`, `STATUSES`) and the API's
// api/routes/firm_clients.py. NOT the portal's client binding below, which is
// a different record (`insolvia_core/clients.py`): a `FirmClient` is the firm's
// directory entry for a person, with or without a portal login.
// ---------------------------------------------------------------------------

/**
 * `archived` leaves the person in the directory — archiving is a status
 * write, never a delete (ADR 0022).
 */
export type FirmClientStatus = (typeof FIRM_CLIENT_STATUSES)[number];

/**
 * A person in the firm's client directory — `/v1/firm/clients`, gated by the
 * `clients` feature. One client has many cases over time; a prospect is a
 * client with no case yet.
 *
 * **Snake_case**, for {@link LibraryCreditor}'s reason: the identity fields
 * are the case domain's own shapes ({@link PersonName}, {@link Address},
 * {@link OtherName}), reused verbatim so a client copied onto a debtor needs
 * no mapping. Absent optional fields are omitted by the server, never `null`.
 */
export type FirmClient = Out<typeof V.vFirmClient>;

/**
 * `POST /v1/firm/clients/{id}/merge`'s answer: the survivor as it now stands
 * and the merged client, archived with `merged_into`. Deliberately no count of
 * the cases moved — it would include cases the caller may not see.
 */
export type FirmClientMerge = Out<typeof V.vMergedClients>;

/**
 * The `POST` / `PUT /v1/firm/clients/{id}` body — a WHOLE record, never a
 * partial PATCH ({@link LibraryCreditorDraft}'s reason): a field omitted from
 * a PUT is cleared. `status`, `created_by` and the tax ID are the server's and
 * are not part of the draft; archive with `setFirmClientStatus`.
 */
export type FirmClientDraft = In<typeof V.vFirmClientSave>;

/**
 * One entry of `GET /v1/firm/clients/{id}/cases` (ADR 0022): a case the
 * caller may see, and which debtor of it the client is.
 */
export type FirmClientCase = Out<typeof V.vClientCase>;

// ---------------------------------------------------------------------------
// The client portal (ADR 0023) — mirrors insolvia_core/portal_access.py
// (`access_json`, `CLIENT_ROLES`, `STATUSES`; keyed to the client record
// since #501) and the API's
// api/routes/portal_invitations.py (the FIRM side, staff tokens) and
// api/routes/portal.py (the CLIENT side, portal tokens).
// ---------------------------------------------------------------------------

/**
 * Which debtor a portal client answers for. Never `non_filing_spouse` — who
 * has no login in v1.
 */
export type ClientRole = (typeof CLIENT_ROLES)[number];

/**
 * `invited` until the client's first portal request, `active` after it,
 * `revoked` once the firm withdraws access (kept, not deleted).
 */
export type PortalClientStatus = (typeof PORTAL_CLIENT_STATUSES)[number];

/** A firm client's portal login, as a FIRM USER sees it (#501). */
export type PortalAccess = Out<typeof V.vPortalAccess>;

/**
 * A firm client and their portal login, `null` when never invited — what
 * invite, resend and revoke on `/v1/firm/clients/{clientId}/portal/…` answer.
 */
export type ClientPortal = Out<typeof V.vClientPortal>;

/**
 * One debtor of a case, as the case's portal panel shows them: the client
 * record they name, its login, and the per-case facts (hidden, shared login).
 */
export type PortalClient = Out<typeof V.vPortalClient>;

/**
 * `GET /v1/portal/me` — who the portal says the signed-in CLIENT is: the
 * client record's name and the firm. Called with a portal session's token,
 * never a staff one. The cases are {@link PortalCase}s.
 */
export type PortalMe = Out<typeof V.vPortalMe>;

/**
 * One of the signed-in client's cases (`GET /v1/portal/cases`): its id, the
 * debtor roles the client answers for on it, and its public status. Every
 * other portal call is scoped to one of these ids.
 */
export type PortalCase = Out<typeof V.vPortalCase>;

/**
 * What a client may read of their case (ADR 0023 decision 4): its chapter
 * and its stage, read server-side through a projection.
 */
export type PortalCaseStatus = Out<typeof V.vCasePublicStatus>;

export type QuestionnaireSectionId = (typeof QUESTIONNAIRE_SECTION_IDS)[number];

/** One section as a FIRM USER configures it — `GET /v1/firm/questionnaire`. */
export type FirmQuestionnaireSection = Out<typeof V.vQuestionnaireSection>;

/**
 * `GET`/`PUT`/`DELETE /v1/firm/questionnaire` — EVERY section, switched off
 * or not. `isDefault` means the firm has stored nothing (never saved, or
 * reset); `updatedAt`/`updatedBy` are `null` then.
 */
export type FirmQuestionnaire = Out<typeof V.vQuestionnaire>;

/**
 * `PUT /v1/firm/questionnaire` — the WHOLE config: every section exactly
 * once. Instructions blank, `null` or identical to the default are stored
 * as "use the default".
 */
export type SaveFirmQuestionnaireRequest = In<typeof V.vQuestionnaireSave>;

/** One section as the CLIENT reads it — title, the instructions in force,
 * and (ADR 0023 PR 4) its questions in order. */
export type PortalQuestionnaireSection = Out<typeof V.vPortalSection>;

/** See {@link PORTAL_INPUT_TYPES}. */
export type PortalInputType = (typeof PORTAL_INPUT_TYPES)[number];

/** An `address` input's value. Every member optional, as on every form. */
export type PortalAnswerAddress = Out<typeof V.vAddress>;

/** One box of a question. `key` is the key in the answer's `value`. */
export type PortalQuestionInput = Out<typeof V.vAnswerInput>;

/**
 * One question as the portal renders it (`insolvia_core.questions`). Where
 * the answer lands in the case is the server's business and is not sent.
 * `repeats`: many answers (each vehicle), else one live answer at a time —
 * a second while the first is pending is a 409; change the first instead.
 * `perDebtor`: answered for a filing role.
 */
export type PortalQuestion = Out<typeof V.vQuestion>;

/** An answer's value: input key → that input's value. */
export type PortalAnswerValue = Readonly<Record<string, unknown>>;

/**
 * A client's own answer, as `/v1/portal/cases/{caseId}/answers` returns it — the value
 * they gave and where it stands. An answer is a candidate in the firm's
 * review queue: `pending` until a person at the firm accepts (`accepted` /
 * `corrected`) or rejects it, or the client withdraws it. Only `pending`
 * may be changed or withdrawn.
 */
export type PortalAnswer = Out<typeof V.vAnswer>;

/**
 * `POST /v1/portal/cases/{caseId}/answers`. `filingRole` may be left out by a client who
 * holds one role; a client holding both must say which.
 */
export type CreatePortalAnswerRequest = In<typeof V.vAnswerSubmission>;

/**
 * `GET /v1/portal/cases/{caseId}/questionnaire` — the sections this client's firm shows
 * them, enabled ones only. Nothing says what is switched off.
 */
export type PortalQuestionnaire = Out<typeof V.vPortalQuestionnaire>;

/** One person linked to a case, as `GET /v1/cases/{id}/assignees` returns them. */
export type CaseAssignee = Out<typeof V.vAssignee>;

// ---------------------------------------------------------------------------
// Tasks (issue #356 / 14.4) — the case checklist: `/v1/cases/{caseId}/tasks`
// and `GET /v1/me/tasks`. The contract lives in
// `services/api/src/insolvia_api/api/routes/tasks.py` and
// `packages/insolvia_core/src/insolvia_core/tasks.py`.
//
// NO PROVENANCE — unlike the case-domain entities below, a task is
// operational metadata, not case data printed on a form (`core/tasks.py`'s
// module docstring owns the argument).

/**
 * One task of a case, as every task endpoint returns it.
 *
 * `overdue` is server-COMPUTED on every read, never stored — it is `true`
 * only when {@link dueDate} is in the past AND {@link done} is `false`. Do
 * not compute your own version from `dueDate`; the server's clock and
 * "today" are the ones that count, and computing it independently invites
 * the client and the server disagreeing right at a day boundary.
 */
export type Task = Out<typeof V.vTask>;

/**
 * The `POST /v1/cases/{caseId}/tasks` request body. Only {@link subject} is
 * required — everything else is filled in later with
 * {@link InsolviaApiClient.updateTask}. `done` is never accepted here: every
 * task starts not-done.
 */
export type CreateTaskRequest = In<typeof V.vTaskCreation>;

/**
 * The `PATCH /v1/cases/{caseId}/tasks/{taskId}` request body — edit, reassign,
 * complete or reopen a task, all through this one shape.
 *
 * **THREE STATES, not two, for {@link description}, {@link dueDate},
 * {@link assigneeSubject} and {@link formSeries}.** Leave the key OUT of the
 * object entirely to leave that field unchanged; set it to `null` to CLEAR
 * it (unassign a task, remove a due date); set it to a value to replace it.
 * Clear with `{ dueDate: null }`, never `{ dueDate: undefined }`, which is
 * indistinguishable from omitting the key at the JSON layer and would be
 * silently read as "leave unchanged" by the wire format, not "clear".
 *
 * `subject` cannot be cleared, only replaced — a task with no title is not a
 * task. `done` follows the same two-state rule `subject` does: set it to
 * complete or reopen the task, and {@link Task.completedAt} follows it
 * server-side — never send `completedAt` yourself, there is nowhere to send it.
 */
export type UpdateTaskRequest = In<typeof V.vTaskUpdate>;

/**
 * `GET /v1/me/tasks` query options.
 *
 * `scope: 'mine'` (the server's default, and this package's when the whole
 * options object is omitted) keeps only tasks assigned to the caller.
 * `'firm'` drops that filter and returns every task on every case the
 * caller can reach — the dashboard's firm-wide toggle (issue 14.7 / #359).
 * Neither widens which CASES are read, only which of a reachable case's
 * tasks come back — see `api/routes/tasks.py`'s docstring.
 */
export interface ListMyTasksOptions {
  readonly scope?: 'mine' | 'firm' | undefined;
}

/**
 * `GET /v1/me/tasks` query options rendered as `URLSearchParams`, omitting
 * `scope` entirely when absent or `'mine'` — the server's own default —
 * rather than sending it explicitly, the same omit-when-absent rule
 * {@link listCasesQuery} follows.
 */
export function listMyTasksQuery(options: ListMyTasksOptions): URLSearchParams {
  const params = new URLSearchParams();
  if (options.scope !== undefined && options.scope !== 'mine') {
    params.set('scope', options.scope);
  }
  return params;
}

/**
 * The `POST /v1/waitlist` request body.
 *
 * `name`, `firm`, and `email` are required by the API; the rest are optional
 * and omitted from the JSON entirely when absent (the API treats absent and
 * empty identically, but omitting keeps requests minimal and mirrors what
 * the marketing form sends).
 *
 * The optional fields are typed `string | undefined` rather than leaning on
 * `exactOptionalPropertyTypes` to forbid an explicit `undefined`: a form
 * hands you `string | undefined` values, and making every call site build
 * the object conditionally would scatter the omit-when-absent rule across
 * the codebase. `JSON.stringify` treats absent and `undefined` identically,
 * so neither is sent.
 */
export type WaitlistSubmission = In<typeof V.vWaitlistSubmission>;

/** The `POST /v1/waitlist` 201 response: `{"id", "submittedAt"}`. */
export type WaitlistConfirmation = Out<typeof V.vWaitlistReceipt>;

/** A {@link WaitlistConfirmation}'s `submittedAt` parsed as a `Date`. */
export function submittedAtUtc(confirmation: WaitlistConfirmation): Date {
  return new Date(confirmation.submittedAt);
}

/**
 * The bankruptcy chapter a case is filed under. A union of numeric literals
 * rather than `number`, so an invalid chapter is a compile error at the call
 * site, not just a server-side rejection.
 */
export type CaseChapter = (typeof CASE_CHAPTERS)[number];

export type CaseStatus = (typeof CASE_STATUSES)[number];

/**
 * The statuses at or after filing — a petition on the court's docket. Mirrors
 * `insolvia_core.cases.FILED_STATUSES`; "is this case filed" means membership
 * here, never `status === 'filed'`, because a discharged or closed case is
 * still a filed petition.
 */
export const FILED_CASE_STATUSES: readonly CaseStatus[] = [
  'filed',
  'discharged',
  'dismissed',
  'closed',
];

/** Whether a case in `status` has a petition on the court's docket. */
export function isFiledStatus(status: CaseStatus): boolean {
  return FILED_CASE_STATUSES.includes(status);
}

/**
 * The moves the server accepts from each status — mirrors
 * `insolvia_core.cases.TRANSITIONS`, so a screen offers only moves that will
 * land. Forward along the funnel, with two ways back: between `intake` and
 * `ready_to_file`, and `closed` back to `filed` (a reopened case).
 */
export const CASE_TRANSITIONS: Readonly<Record<CaseStatus, readonly CaseStatus[]>> = {
  intake: ['ready_to_file', 'filed'],
  ready_to_file: ['intake', 'filed'],
  filed: ['discharged', 'dismissed', 'closed'],
  discharged: ['closed'],
  dismissed: ['closed'],
  closed: ['filed'],
};

export type ProspectStage = (typeof PROSPECT_STAGES)[number];

export type ExemptionSet = (typeof EXEMPTION_SETS)[number];

/**
 * A case, as returned by every `/v1/cases` endpoint:
 * `{"id", "createdBy", "chapter", "district", "status", "createdAt",
 * "updatedAt"}`.
 *
 * **There is no `firmId`.** Every caller who can see a case is in its firm by
 * construction, so the id would echo the reader's own tenant back at them.
 */
export type Case = Out<typeof V.vCase>;

/**
 * The `POST /v1/cases` request body: `{"chapter", "court", "division",
 * "client_ids"}`, all required. `court` and `division` are codes from
 * {@link CourtRegistry} (issue #360); the server refuses a pair it does not
 * know with a 400 keyed `court` or `division`, and refuses a typed `district`
 * by name.
 */
export type CreateCaseRequest = In<typeof V.vCaseOpening>;

/**
 * `GET /v1/cases` query options. Both optional and, per this package's rule,
 * omitted from the query string entirely when absent — see
 * {@link listCasesQuery}.
 */
export interface ListCasesOptions {
  /** Maximum number of cases to return. */
  readonly limit?: number | undefined;
  /** An opaque pagination cursor from a previous {@link ListCasesResult.nextCursor}. */
  readonly cursor?: string | undefined;
  /**
   * `true` lists the ARCHIVE instead of the working list (issue #355). A
   * cursor from one view is refused (400) by the other.
   */
  readonly archived?: boolean | undefined;
}

/**
 * `GET /v1/cases` query options rendered as `URLSearchParams`, with absent
 * fields omitted entirely — never sent as an empty or literal `"undefined"`
 * value: the request bodies' omit-when-absent rule, at the query string.
 */
export function listCasesQuery(options: ListCasesOptions): URLSearchParams {
  const params = new URLSearchParams();
  if (options.limit !== undefined) {
    params.set('limit', String(options.limit));
  }
  if (options.cursor !== undefined) {
    params.set('cursor', options.cursor);
  }
  if (options.archived === true) {
    params.set('archived', 'true');
  }
  return params;
}

/**
 * The `GET /v1/cases` 200 response: `{"cases", "nextCursor"?}`.
 *
 * {@link nextCursor} is **absent, not `null`**, when there are no more pages —
 * mirroring the wire exactly, the same convention this package's request
 * models use for absent optional fields.
 */
export type ListCasesResult = Out<typeof V.vCases>;

/**
 * The `PATCH /v1/cases/{caseId}` request body: any subset of `{"chapter",
 * "court" + "division", "status", "prospect_stage", "exemption_set", the two
 * dates and the four docket facts}`. An omitted (or `undefined`) key means
 * "leave unchanged" and is not sent; `null` is sent, and clears.
 */
export type UpdateCaseChanges = In<typeof V.vCaseUpdate>;

/**
 * One event in a case's lifecycle history, from `GET /v1/cases/{caseId}/lifecycle`
 * (ADR 0027): a status move (who recorded it, when, the court's date, and the
 * chapter — on the first `filed` event, the petition chapter), or a conversion.
 */
export type CaseLifecycleEvent = Out<typeof V.vLifecycleEvent>;

/** `recordedBy` when the filing worker moved the case (services/api `cases.FILING_WORKER_ACTOR`). */
export const FILING_WORKER_ACTOR = 'filing-worker';

// ---------------------------------------------------------------------------
// Events, the calendar and the feed — mirrors
// services/api/src/insolvia_api/api/schemas/events.py (`Event`),
// api/routes/events.py and api/routes/calendar.py (issue 14.6 / #358).
// SNAKE_CASE on the wire, like every case-domain body.
// ---------------------------------------------------------------------------

/**
 * One calendar event — a case's (`case_id` present) or the firm's own.
 *
 * `all_day` decides how `start`/`end` read: form dates (`YYYY-MM-DD`, `end`
 * INCLUSIVE) when true, RFC 3339 UTC instants (`...Z`) when false.
 *
 * `generated` events were written by the deadline engine from the case's
 * filed and § 341 dates and name their rule (`rule_id`, `rule_citation`).
 * They cannot be edited or deleted — only DISMISSED, which is what
 * {@link InsolviaApiClient.dismissCaseEvent} does — and a dismissal survives
 * regeneration.
 */
export type CalendarEvent = Out<typeof V.vEvent>;

/**
 * The `POST`/`PUT` body for a hand-made event — a WHOLE record, never a
 * partial PATCH, for the same reason {@link LibraryCreditorDraft} is one.
 *
 * `start` alone is enough: a bare date makes an all-day event ending the
 * same day; an instant makes a timed one ending an hour later. `all_day`
 * only needs stating when `start`'s shape would guess wrong.
 */
export type CalendarEventDraft = In<typeof V.vEventDraft>;

/** `GET /v1/calendar`'s query: a window, and two optional narrowings. */
export interface CalendarWindowOptions {
  /** Inclusive, `YYYY-MM-DD`. */
  readonly from: string;
  /** Inclusive, `YYYY-MM-DD`. At most 400 days after `from`. */
  readonly to: string;
  /** A firm-user subject, or `'me'` for the caller. */
  readonly attendee?: string | undefined;
  /** One case. A case the caller cannot see answers empty, not 404. */
  readonly caseId?: string | undefined;
}

export function calendarWindowQuery(options: CalendarWindowOptions): URLSearchParams {
  const params = new URLSearchParams();
  params.set('from', options.from);
  params.set('to', options.to);
  if (options.attendee !== undefined) params.set('attendee', options.attendee);
  if (options.caseId !== undefined) params.set('case_id', options.caseId);
  return params;
}

/** The `GET /v1/calendar` 200 body: the window echoed, and its events in start order. */
export type CalendarWindow = Out<typeof V.vCalendarWindow>;

/**
 * `POST /v1/me/calendar-token`'s 201 body: the feed token, returned ONCE —
 * only its hash is stored — and the path a calendar application subscribes
 * to. {@link InsolviaApiClient.mintCalendarToken} adds the absolute `feedUrl`.
 */
export type CalendarFeedToken = Out<typeof V.vCalendarFeedToken> & {
  /** The absolute feed address: the API origin plus `feedPath`. Added by the client. */
  readonly feedUrl: string;
};

// ---------------------------------------------------------------------------
// Pipeline jobs — mirrors services/api/src/insolvia_api/core/jobs.py
// (`job_json`, `KINDS`, `STATUSES`) and api/routes/jobs.py (ADR 0018).
// ---------------------------------------------------------------------------

/**
 * The job kinds the API accepts today. The exact `KINDS` tuple from
 * `core/jobs.py`: `echo` (the walking skeleton), `packet_assembly` (the
 * Chapter 7 packet, issue #96) and `petition_review` (the AI review's
 * advisory findings, issue #97).
 */
export type JobKind = (typeof JOB_KINDS)[number];

/**
 * Where a job sits. `queued` and `running` mean poll again; `succeeded` and
 * `failed` are settled — except that a `failed` job whose failure was
 * infrastructure (category `internal`) is still being retried by the
 * pipeline and may yet flip to `succeeded`. Only `succeeded` never changes.
 */
export type JobStatus = (typeof JOB_STATUSES)[number];

/**
 * Why a job failed, in words safe to show the preparer. `category` is a
 * machine key (`case_incomplete`, `internal`, …); `message` is the sentence
 * to render.
 */
export type JobFailure = Out<typeof V.vJobFailure>;

// ---------------------------------------------------------------------------
// Output options (issue 13.11) — mirrors
// services/api/src/insolvia_api/core/form_overlay.py (`OutputOptions`,
// `output_options_json`, `parse_output_options`). Shared by packet assembly
// ({@link InsolviaApiClient.acceptCaseJob}'s `packet_assembly` kind, recorded
// on the resulting {@link Packet}) and the single-form preview
// ({@link InsolviaApiClient.getCaseFormPreview}, echoed on {@link FormPreview}).
// ---------------------------------------------------------------------------

/**
 * Which pages of a rendered form to keep: every page (`'all'`), only the
 * pages carrying a signature line (`'only'` — a signing-meeting print), or
 * every page EXCEPT those (`'omit'`). A form with no signature line of its
 * own contributes nothing under `'only'`; a form that is entirely a
 * signature block (B106Dec) contributes nothing under `'omit'`.
 */
export type SignaturePagesMode = 'all' | 'only' | 'omit';

export const SIGNATURE_PAGES_MODES: readonly SignaturePagesMode[] = ['all', 'only', 'omit'];

/**
 * The output options an already-produced {@link Packet} or {@link FormPreview}
 * was rendered with — `output_options_json`'s exact shape, every field
 * present so "the plain filing set" is itself a recorded fact, not an
 * absence. `forms` is absent, never an empty array, when every form the case
 * files was included (only {@link Packet.options} ever carries it — a
 * preview already names its one form).
 */
export type OutputOptions = Out<typeof V.vOutputOptions>;

/**
 * The request-side shape: every field optional and, per this package's
 * omit-when-absent rule, left out of the wire body/query entirely rather
 * than sent as `false`/`"all"` — the server fills in exactly the same
 * defaults {@link OutputOptions} states explicitly once rendered.
 */
export type OutputOptionsRequest = Partial<ReadonlyArrays<OutputOptions>>;

/**
 * {@link OutputOptionsRequest} without `forms` — what
 * {@link InsolviaApiClient.getCaseFormPreview} takes, so naming a forms
 * subset on a route that already names one form in its URL is a type error,
 * not just a 400 from the server.
 */
export type FormPreviewOptions = Omit<OutputOptionsRequest, 'forms'>;

/**
 * {@link FormPreviewOptions} rendered as `URLSearchParams` — the preview
 * route's query-string spelling of the same options, absent fields omitted
 * entirely exactly as {@link listCasesQuery} does.
 */
export function formPreviewQuery(options: FormPreviewOptions): URLSearchParams {
  const params = new URLSearchParams();
  if (options.draftWatermark !== undefined) {
    params.set('draftWatermark', String(options.draftWatermark));
  }
  if (options.printDate !== undefined) {
    params.set('printDate', String(options.printDate));
  }
  if (options.signaturePages !== undefined) {
    params.set('signaturePages', options.signaturePages);
  }
  if (options.signElectronically !== undefined) {
    params.set('signElectronically', String(options.signElectronically));
  }
  if (options.amendedOnly !== undefined) {
    params.set('amendedOnly', String(options.amendedOnly));
  }
  return params;
}

// ---------------------------------------------------------------------------
// Assembled packets — mirrors services/api/src/insolvia_api/core/packets.py
// (`packet_json`) and api/routes/packets.py (issue #96).
// ---------------------------------------------------------------------------

/**
 * One assembled Chapter 7 packet, as returned by `GET
 * /v1/cases/{caseId}/packets`. Produced by the `packet_assembly` pipeline job
 * — trigger with {@link InsolviaApiClient.acceptCaseJob}, poll with
 * {@link InsolviaApiClient.getCaseJob}, then download through
 * {@link InsolviaApiClient.getPacketUrl}.
 *
 * A packet is immutable: re-assembly creates a NEW record rather than
 * replacing this one, so the packet an attorney reviewed stays the packet
 * they reviewed.
 */
export type Packet = Out<typeof V.vPacket>;

/**
 * The `GET /v1/cases/{caseId}/packets/{packetId}/url` 200 response — the same
 * `{"url", "method", "expiresAt"}` short-lived capability shape the document
 * download uses ({@link DocumentDownload}), minted by the same route pattern.
 */
export type PacketDownload = DocumentDownload;

// ── The forms hub (issue 13.2 / #343) — mirrors
// services/api/src/insolvia_api/core/forms_hub.py and
// api/routes/forms_hub.py ─────────────────────────────────────────────────

/** Whether {@link FormMetric.value} counts entities or totals a dollar figure. */
export type FormMetricKind = 'count' | 'total';

/**
 * One hub row's single number — `form_metric_json`'s exact shape.
 *
 * `value` is always a STRING, for the same reason {@link CaseTotals}' members
 * are: a `'total'` is a decimal amount, and even a `'count'` is kept a string
 * so the wire type does not change with the kind. Never parse and re-render
 * it — show it as given.
 */
export type FormMetric = Out<typeof V.vFormMetric>;

/**
 * One row of `GET /v1/cases/{caseId}/forms` — a form this case's chapter and
 * pin require (the server's `packet_form_series`, never re-derived here),
 * what it is called, its one metric where the hub defines one for it
 * (Schedules A/B-H count the entities they print; I and J total a dollar
 * figure; every other form carries none), and the slice of the completeness
 * gate's problem list that belongs to it.
 *
 * `series` is the `form/<x>` id packet assembly also uses
 * ({@link Packet.formRevisions}'s keys); `form` is the short key this same
 * row's preview URL takes ({@link InsolviaApiClient.getCaseFormPreview}).
 */
export type CaseForm = Out<typeof V.vFormSummary>;

/** Which of the three file checks a {@link FilingSetCheck} is. */
export type FilingSetCheckName = 'size' | 'text_layer' | 'page_size';

/**
 * A check's result. `unmeasured` means nobody has measured the file — no
 * filing-set packet yet, a packet from before measurement, or a document
 * prepared outside Insolvia — never "it passed".
 */
export type FilingSetCheckOutcome = 'pass' | 'fail' | 'warn' | 'unmeasured';

export type FilingSetCheck = Out<typeof V.vDocumentCheck>;

/**
 * How a document reaches the docket: uploaded as listed (`file`), as an
 * event of its own, under the court's restricted SSN-statement event
 * (B121), or not at all (B121 in a court that takes the number on its
 * opening screen instead).
 */
export type FilingDocumentHandling = 'file' | 'own_event' | 'restricted' | 'not_filed';

/** One document of the filing set, in the court's docket order. */
export type FilingDocument = Out<typeof V.vFilingDocument>;

/**
 * A checklist line's state. `action` is a step the attorney takes outside
 * Insolvia; `confirm` is a court fact the registry has not verified.
 */
export type ChecklistItemStatus = 'ready' | 'missing' | 'action' | 'confirm';

export type FilingChecklistItem = Out<typeof V.vFilingChecklistItem>;

/** Where a per-court figure came from: the court (verified or not), or the common default. */
export type FilingSetBasis = 'court' | 'court_unverified' | 'default';

/**
 * `GET /v1/cases/{caseId}/filing-set` (ADR 0024 build PR 3) — the documents
 * the attorney files, in the court's docket order and names, each checked
 * against the court's file rules, and the hand-off checklist built from the
 * case record. Files nothing; carries no tax identifier.
 */
export type FilingSet = Out<typeof V.vFilingSet>;

/**
 * One packet file as the assembly worker measured it — what an approval
 * binds each document to (ADR 0024 build PR 6).
 */
export type FilingApprovalFile = Out<typeof V.vDocumentFile>;

/** One document of what an approval would cover, in docket order. */
export type FilingApprovalDocument = Out<typeof V.vApprovalDocument>;

/**
 * WHAT THE ATTORNEY IS SHOWN, and approves: the court, the documents in
 * docket order with their sizes and digests, the checklist, the fee
 * handling, and `digest` over all of it plus the case record behind it
 * (`services/api core/filing_approval.py` defines it). Approve by posting
 * back exactly this `digest` — the server refuses any other.
 */
export type FilingApprovalBasis = Out<typeof V.vApprovalBasis>;

/**
 * `pending` until the filing worker uses it (`consumed`, once), or it is
 * `voided`, or it lapses (`expired`).
 */
export type FilingApprovalStatus = 'pending' | 'consumed' | 'voided' | 'expired';

/** Why an approval was voided. `changed`: the filing set is not what was approved. */
export type FilingApprovalVoidReason = 'changed' | 'superseded' | 'cancelled' | 'enqueue_failed';

/** A case's current approval. */
export type FilingApproval = Out<typeof V.vApproval>;

/**
 * `GET`/`POST`/`DELETE /v1/cases/{caseId}/filing-approval` (ADR 0024,
 * guardrail 1): what would be approved, and the case's current approval
 * (absent when there has never been one).
 */
export type FilingApprovalView = Out<typeof V.vFilingApprovalView>;

/**
 * The filing worker's states (`insolvia_core.filings`). `handed_back`,
 * `outcome_unknown` and `filed` are terminal; the first two are what the
 * attorney resolves.
 */
export type FilingState =
  | 'claimed'
  | 'signed_in'
  | 'uploading'
  | 'at_final_submit'
  | 'submitted'
  | 'filed'
  | 'handed_back'
  | 'outcome_unknown';

/** Why the worker stopped and what the attorney does next, in words. */
export type FilingHandBack = Out<typeof V.vHandBack>;

/** What the court's confirmation screen said. */
export type FilingConfirmation = Out<typeof V.vConfirmation>;

/** `filed`: the court has it. `not_filed`: it does not — the case is free to approve again. */
export type FilingResolutionOutcome = 'filed' | 'not_filed';

/** The attorney's recorded answer to a hand-back. */
export type FilingResolution = Out<typeof V.vResolution>;

/** One filing record, as `GET .../filing-approval` serves it. */
export type FilingRecord = Out<typeof V.vFiling>;

/**
 * `POST /v1/cases/{caseId}/filings/{filingId}/resolution`'s body. The
 * attorney must have checked the court's docket; `filed` needs the number
 * and petition date the docket shows.
 */
export type FilingResolutionRequest = In<typeof V.vResolutionSubmission>;

/**
 * `GET /v1/cases/{caseId}/forms/{form}/preview` — the creditor-matrix
 * route's own 200-either-way contract, applied to one form: a short-lived
 * download URL (`problems` empty), or every reason it could not render yet
 * (`problems` non-empty, the three URL members absent) — never both, and
 * never a partial form.
 *
 * `url`/`method`/`expiresAt` are the same bearer capability
 * {@link PacketDownload} carries; do not log or cache the URL.
 */
export type FormPreview = Out<typeof V.vFormPreview>;

/**
 * A pipeline job, as returned by both `/v1/cases/{caseId}/jobs` endpoints:
 * `{"id", "kind", "status", "createdBy", "attempts", "createdAt",
 * "updatedAt"}` plus `failure` only when failed and `result` only when
 * succeeded — both **absent** otherwise, never `null`.
 *
 * There is no `caseId`: the caller named the case in the URL.
 */
export type Job = Out<typeof V.vJob>;

// ---------------------------------------------------------------------------
// Extraction review — mirrors insolvia_core/candidates.py (`candidate_json`,
// `STATUSES`, `ORIGIN_CHANNELS`) and api/routes/extraction_review.py (8.9).
// ---------------------------------------------------------------------------

/**
 * Where a candidate sits. `pending` awaits a human; `accepted`, `corrected`
 * and `rejected` are review outcomes (retained — they are the extraction
 * quality feedback loop); `withdrawn` is the proposer's own retraction, an
 * MCP-surface act.
 */
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

/** Which surface wrote a candidate, and as whom — never client-claimed. */
export type CandidateOrigin = Out<typeof V.vCandidateOrigin>;

/**
 * One row of a case's review queue: a machine-proposed record awaiting (or
 * past) human confirmation. `payload` is the proposed record in the target
 * collection's own body shape; the server re-validates whatever comes back,
 * so the loose typing here never becomes a write.
 */
export type ExtractionCandidate = Out<typeof V.vCandidate> & {
  /** `locator.page` when the extraction named a page. Added by the client. */
  readonly locatorPage?: number;
};

/** The question a client-answered candidate answers. */
export type CandidateQuestion = Out<typeof V.vReviewQuestion>;

/** What a reviewer may do with one pending candidate. */
export type ReviewAction = 'accept' | 'reject';

/**
 * The review request: `accept` (optionally with the record as the human
 * corrected it — full body, same shape as the collection's own PUT) or
 * `reject`. One candidate per call, deliberately: bulk-accept must not
 * become blind-accept.
 */
export type ReviewCandidateRequest = In<typeof V.vCandidateReview>;

/** A review's answer: the resolved candidate, plus the record an accept wrote. */
export type ReviewedCandidate = Out<typeof V.vReviewOutcome>;

// ---------------------------------------------------------------------------
// Case documents — mirrors services/api/src/insolvia_api/core/documents.py
// (`document_json`, `KINDS`, `CONTENT_TYPES`, `STATUSES`, `MAX_BYTE_SIZE`) and
// api/routes/documents.py.
// ---------------------------------------------------------------------------

/**
 * What the uploader says a document is. The exact `KINDS` tuple from
 * `core/documents.py`, in the same order, because the API's 400 message lists
 * them in it.
 *
 * A **runtime array first**, with the type derived from it, rather than a
 * hand-written union: the array is the thing a file picker needs to render its
 * options, and deriving the type means the list and the type cannot drift.
 * (`as const` + an indexed access, not an `enum` — `erasableSyntaxOnly` is on;
 * see {@link CaseStatus}.)
 *
 * It is a **claim**, not a verified fact: nothing server-side reads the bytes,
 * so a PDF labelled `pay_stub` may be anything. A caller that genuinely does
 * not know sends `'other'`.
 */
export const DOCUMENT_KINDS = [
  'credit_report',
  'pay_stub',
  'bank_statement',
  'tax_return',
  'identification',
  'court_notice',
  'other',
] as const;

/** One of {@link DOCUMENT_KINDS}. */
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/**
 * Narrows an arbitrary string to a {@link DocumentKind} — for a caller holding
 * a value from outside the type system (a picker's `value`, a stored draft).
 */
export function isDocumentKind(value: string): value is DocumentKind {
  return (DOCUMENT_KINDS as readonly string[]).includes(value);
}

/**
 * The content types the API accepts, verbatim from `CONTENT_TYPES` in
 * `core/documents.py`. An allowlist there and here: anything else is a 400
 * with a `contentType` field message.
 *
 * The API lowercases what it is sent and signs the **normalised** spelling, so
 * these are lowercase and a caller must not send `Application/PDF` — the
 * mismatch would surface as an opaque `SignatureDoesNotMatch` on the PUT.
 * Use {@link isDocumentContentType} to narrow a `File.type`, which is a plain
 * `string` and already lowercase per the File API.
 */
export const DOCUMENT_CONTENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/tiff',
] as const;

/** One of {@link DOCUMENT_CONTENT_TYPES}. */
export type DocumentContentType = (typeof DOCUMENT_CONTENT_TYPES)[number];

/**
 * Narrows an arbitrary string — typically a `File.type` — to a
 * {@link DocumentContentType}, so a rejected file can be reported at the
 * picker instead of after a round trip.
 */
export function isDocumentContentType(value: string): value is DocumentContentType {
  return (DOCUMENT_CONTENT_TYPES as readonly string[]).includes(value);
}

/**
 * 50 MiB — `MAX_BYTE_SIZE` in `core/documents.py`. Exported so a picker can
 * refuse an oversized file before a request, and because the limit is bound
 * into the presigned signature: a larger body is refused by S3, not by us.
 */
export const MAX_DOCUMENT_BYTE_SIZE = 50 * 1024 * 1024;

/** One of {@link DOCUMENT_STATUSES}. */
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/**
 * A document of a case, as `document_json` renders it:
 * `{"id", "caseId", "kind", "fileName", "contentType", "byteSize",
 * "uploadedAt", "status"}`.
 *
 * `uploadedBy`, `storageRef` and `etag` are stored server-side and
 * deliberately not in the body — the object key and its etag are the API's
 * business, and a client that knew the layout could come to depend on it.
 *
 * {@link kind} and {@link contentType} are plain strings here while the
 * *request* models use the unions above, and the asymmetry is deliberate: a
 * value the caller is about to send should be a compile error when it is not
 * one the API accepts, but a value the API sends back must not be able to
 * break decoding of a whole page of documents if the server's allowlist ever
 * grows. {@link status} is the exception — a closed two-value set the UI
 * branches on, where an unrecognised value means the client cannot tell "you
 * can open this" from "this never uploaded", and failing loudly beats
 * guessing.
 */
export type Document = Out<typeof V.vDocument>;

export type DocumentChannel = (typeof DOCUMENT_CHANNELS)[number];

/**
 * The `POST /v1/cases/{caseId}/documents` request body: `{"kind", "fileName",
 * "contentType", "byteSize"}`, all four required, and `requestId` when the
 * upload answers one of the case's document requests.
 *
 * `contentType` and `byteSize` are validated here and then **bound into the
 * presigned signature**, so they are not merely declarations: an upload whose
 * body is a different length, or whose `Content-Type` header differs, is
 * refused by S3 with a signature error the client cannot interpret. Send the
 * real values.
 *
 * There is no `provenance` field and the API refuses one: provenance describes
 * values extracted *from* a document, not the document itself.
 */
export type CreateDocumentRequest = In<typeof V.vDocumentUploadRequest>;

/**
 * The capability minted alongside a new document record: one HTTP request,
 * to one object, for a few minutes.
 *
 * **{@link headers} is passed through untouched and is not a fixed shape.**
 * The server chooses which headers it signs (today: `Content-Type` and the
 * tag that makes an unconfirmed upload reapable — deliberately no encryption
 * header, the bucket's default supplies that), and S3 checks every one.
 * Modelling it as an interface with named
 * keys would mean a header added server-side was silently dropped by every
 * deployed client, turning every upload into a 403 that looks like a bug here.
 * Send this map verbatim, add nothing, and in particular never add an
 * `Authorization` header — the URL is already the credential, and one more
 * would invalidate it.
 *
 * `Content-Length` is signed too and is deliberately *not* in this map: every
 * HTTP client sets it from the body, and browsers forbid JavaScript from
 * setting it at all.
 */
export type DocumentUpload = Out<typeof V.vUpload>;

/**
 * The `POST /v1/cases/{caseId}/documents` 201 response:
 * `{"document", "upload"}`.
 *
 * The record is `'pending'` — nothing has landed yet. See
 * {@link InsolviaApiClient.uploadDocument} for what still has to happen, and
 * what it costs to stop here.
 */
export type CreateDocumentResult = Out<typeof V.vDocumentUploadTicket>;

/**
 * The `GET /v1/cases/{caseId}/documents/{documentId}/url` 200 response:
 * `{"url", "method", "expiresAt"}` — a short-lived capability to read one
 * document's bytes.
 *
 * Minted on request rather than attached to every listed document, so one of
 * these means one document was actually fetched. It expires in minutes; ask
 * again rather than caching it.
 */
export type DocumentDownload = Out<typeof V.vDownloadUrl>;

/**
 * Everything {@link InsolviaApiClient.uploadDocument} needs to run the whole
 * create → PUT → complete sequence.
 *
 * **There is no `byteSize`.** It is read from `file.size`, and that is not a
 * convenience: the declared size is bound into the presigned signature, so a
 * number that disagreed with the body would produce a 403 from S3 with nothing
 * in it to explain why. The one value that cannot be wrong is the one taken
 * from the bytes themselves.
 */
export interface UploadDocumentOptions {
  /**
   * The bytes. A `File` from an input or a `Blob` built from one; both carry
   * the `size` this needs.
   */
  readonly file: Blob;
  /**
   * The name to show and to download under. Not taken from `File.name`
   * automatically: the API refuses path separators and invisible characters,
   * and a caller that picked the name deliberately gets a better error than
   * one that inherited it.
   */
  readonly fileName: string;
  /** What the uploader says this is. */
  readonly kind: DocumentKind;
  /**
   * The media type. Required rather than defaulted from `file.type`, which is
   * `string` and can be empty or something the API refuses — narrow it with
   * {@link isDocumentContentType} at the picker, where the user can choose a
   * different file.
   */
  readonly contentType: DocumentContentType;
  /** The case's document request this upload answers, if any. */
  readonly requestId?: string;
}

// ---------------------------------------------------------------------------
// Document request checklists (ADR 0023 PR 5 / #364). The contract lives in
// `packages/insolvia_core/src/insolvia_core/document_requests.py` (the
// shapes), `services/api/.../routes/document_requests.py` (staff) and
// `.../routes/portal_documents.py` (the client).
// ---------------------------------------------------------------------------

export type DocumentRequestStatus = (typeof DOCUMENT_REQUEST_STATUSES)[number];

/** One document a firm asks for — a checklist entry. */
export type ChecklistItem = Out<typeof V.vDocumentChecklistItem>;

/**
 * `GET`/`PUT`/`DELETE /v1/firm/document-checklist`. `isDefault` means the
 * firm has stored nothing and the shipped default is in force;
 * `defaultItems` is that default, always present, so a screen can offer it.
 */
export type FirmDocumentChecklist = Out<typeof V.vDocumentChecklist>;

/** One entry of a checklist save, or one ad-hoc request. */
export type NewChecklistItem = In<typeof V.vDocumentRequestCreation>;

/** `PUT /v1/firm/document-checklist` — the WHOLE list (at most 40). */
export type SaveDocumentChecklistRequest = In<typeof V.vChecklistUpdate>;

/** One document asked of a case's client — the staff view. */
export type DocumentRequest = Out<typeof V.vDocumentRequest>;

/** Arrived against outstanding. `total` excludes waived requests. */
export type DocumentRequestProgress = Out<typeof V.vProgress>;

/** `GET /v1/cases/{caseId}/document-requests`. */
export type CaseDocumentRequests = Out<typeof V.vDocumentRequests>;

/** `POST .../document-requests/from-checklist` — the list after, and how many it added. */
export type ApplyChecklistResult = Out<typeof V.vAppliedChecklist>;

/** A CLIENT's own upload, as the portal shows it — no case id. */
export type PortalUpload = Out<typeof V.vPortalDocument>;

/** One request as the CLIENT reads it, with their own uploads against it. */
export type PortalDocumentRequest = Out<typeof V.vPortalDocumentRequest>;

/** `GET /v1/portal/cases/{caseId}/document-requests`. */
export type PortalDocumentRequests = Out<typeof V.vPortalDocumentRequests>;

/**
 * `POST /v1/portal/cases/{caseId}/documents` — no `kind`: the server files the upload
 * under its request's kind.
 */
export type CreatePortalDocumentRequest = In<typeof V.vPortalDocumentUploadRequest>;

/** The `POST /v1/portal/cases/{caseId}/documents` 201 response. */
export type CreatePortalDocumentResult = Out<typeof V.vPortalDocumentUploadTicket>;

/** Everything {@link InsolviaApiClient.uploadPortalDocument} needs. */
export interface UploadPortalDocumentOptions {
  readonly requestId: string;
  readonly file: Blob;
  readonly fileName: string;
  readonly contentType: DocumentContentType;
}

// ---------------------------------------------------------------------------
// Debtors — B101 Part 1, and the record the rest of a case hangs off. The
// contract lives in `services/api/src/insolvia_api/core/debtors.py` (the
// shapes and the enums), `.../api/routes/debtors.py` (the two endpoints), and
// `.../core/provenance.py` (the `provenance` map every case-scoped record
// carries).
//
// THESE MODELS ARE snake_case WHERE EVERYTHING ABOVE IS camelCase, and that is
// the wire being mirrored rather than drift in this file. `case_json` emits
// `createdAt`; `debtor_json` emits `created_at`, `filing_role`,
// `other_names_used`. This package's rule is that a model shows what actually
// goes over the socket, so it follows the endpoint it mirrors instead of
// smoothing the two spellings together — a client that translated would be the
// only place in the system where a debtor field has two names.
//
// Renaming them to camelCase here would also be unsafe, for a reason that has
// nothing to do with taste. A debtor's `provenance` map is keyed by DOTTED
// PATHS INTO THIS RECORD — `name.given`, `residence_address.line1`,
// `other_names_used[n1].surname` — and the server's grammar for a path segment
// is `[a-z][a-z0-9_]*`, which rejects a capital letter outright. A client whose
// model said `residenceAddress` would build the key `residenceAddress.line1`,
// the API would refuse it as "Not a field path", and the caller would be stuck:
// the value requires provenance and the only key that describes it is refused.
// One spelling, and it is the server's.
// ---------------------------------------------------------------------------

// The four enums below are declared as `as const` arrays with the union
// *derived* from them, unlike {@link CaseStatus} above, which is a bare union.
// Two reasons: the app renders each of these as a picker and needs the options
// at runtime (a `CaseStatus` is chosen by workflow, not from a list), and
// deriving the type means the runtime list and the compile-time union cannot
// drift apart the way two hand-written copies would.

/** Which debtor of a case a record is. See {@link FILING_ROLES}. */
export type FilingRole = (typeof FILING_ROLES)[number];

/** The basis for filing in this district. See {@link VENUE_BASES}. */
export type VenueBasis = (typeof VENUE_BASES)[number];

/** Where the debtor stands on credit counseling. See {@link COUNSELING_STATUSES}. */
export type CounselingStatus = (typeof COUNSELING_STATUSES)[number];

/** Why credit counseling was not required. See {@link COUNSELING_EXEMPTIONS}. */
export type CounselingExemption = (typeof COUNSELING_EXEMPTIONS)[number];

/** Social Security number or ITIN. See {@link TAX_ID_KINDS}. */
export type TaxIdKind = (typeof TAX_ID_KINDS)[number];

/**
 * The tax identifier as EVERY read returns it: the kind and the last four
 * digits, nothing more. The full number is stored encrypted and has no wire
 * shape at all — no endpoint returns it, and the MCP tools cannot either
 * (docs/reference/mcp-surface.md). The one form that prints it, B121, reads
 * it server-side through an audited read.
 */
export type TaxIdView = Out<typeof V.vTaxIdView>;

/**
 * The tax identifier as a write carries it — ONE of two shapes:
 *
 * - `{ kind, value }`: a number being entered, nine digits with or without
 *   dashes. The API validates the shape (SSN vs ITIN rules) and seals it.
 * - `{ kind, last_four }`: the {@link TaxIdView} a read returned, echoed
 *   back to mean "keep what is stored". A PUT replaces the whole record
 *   ({@link PutDebtorRequest}) and a client only ever holds the last four,
 *   so this is how a save that did not touch the number carries it across.
 *   The API refuses an echo that does not match what it holds.
 *
 * Both members present is refused; neither present is refused. Leaving
 * `tax_id` off the request altogether clears the stored number. A client
 * that holds both — a number on file and one being typed — sends the
 * typed one; {@link debtorBodyToJson} applies that rule.
 */
export type TaxIdEntry = In<typeof V.vTaxIdInput>;

/** Who supplied a value. See {@link PROVENANCE_SOURCES}. */
export type ProvenanceSource = (typeof PROVENANCE_SOURCES)[number];

/**
 * Where one field's value came from.
 *
 * **`confirmed_by` and `confirmed_at` are one act, not two fields** — a human
 * said "yes, that is right" at a moment — and the API enforces that:
 * a `ai_extracted` or `imported` entry with either half missing is rejected
 * with a 400, because "nothing extracted enters the case until a human
 * confirms it" is a property of the store rather than a promise about the UI.
 * A `staff_typed` entry needs neither: the person typing it *is* the
 * confirmation.
 *
 * Every member but {@link source} is omitted from the wire when absent, in
 * both directions — see {@link caseEntityBodyToJson}.
 */
export type ProvenanceEntry = Out<typeof V.vProvenanceEntry>;

/**
 * A record's provenance, keyed by **dotted field path** — `name.given`,
 * `credit_counseling.status`, `other_names_used[n1].surname`.
 *
 * A record type rather than a fixed-shape interface, because the key set is
 * open: it is one entry per *populated* field of one particular debtor, and
 * list elements contribute paths named after ids the client chose. Nothing
 * here can be modelled as a property list.
 *
 * Two API rules make this map load-bearing rather than metadata, and both
 * surface as a 400 rather than as a silent drop:
 *
 * 1. **Every populated field carries an entry.** A record with a value and no
 *    entry for it is rejected. {@link staffTypedProvenance} builds a conforming
 *    map so callers never hand-write these keys.
 * 2. **Machine-supplied values must be confirmed by a person.** See
 *    {@link ProvenanceEntry}.
 */
export type ProvenanceMap = Readonly<Record<string, ProvenanceEntry>>;

/** A debtor's legal name. Every part is optional — intake is progressive. */
export type PersonName = Out<typeof V.vPersonName>;

/**
 * An 8-year-lookback alias.
 *
 * **{@link id} is required here even though the API will generate one**, and
 * that is not defensiveness — a generated id makes the request impossible to
 * satisfy. Provenance addresses this row as `other_names_used[<id>].surname`,
 * so a client that omits the id cannot write provenance for the fields it is
 * sending, and the API rejects any populated field with no provenance. The id
 * must therefore be the client's, chosen before the request. It has to match
 * `[A-Za-z0-9_-]+`; anything else is refused rather than replaced.
 */
export type OtherName = Out<typeof V.vOtherName>;

/** A postal address. Every part is optional. */
export type Address = Out<typeof V.vAddress>;

/** B101 line 6: why this district. */
export type Venue = Out<typeof V.vVenue>;

/** B101 line 15. */
export type CreditCounseling = Out<typeof V.vCreditCounseling>;

/**
 * A debtor's case data — everything except server-stamped identity and the
 * provenance map. Shared by {@link PutDebtorRequest} and {@link Debtor}
 * because the API sends back exactly what it accepts.
 *
 * **Every field is optional, by construction rather than by omission.** Intake
 * is progressive: a half-finished questionnaire has to persist, so the API
 * validates shape and type only and accepts absent values everywhere.
 * Completeness against a given chapter's forms is a pre-filing check the forms
 * engine owns, not something this request can fail.
 */
export type DebtorBody = In<typeof V.vDebtorDraft>;

/**
 * The `PUT /v1/cases/{caseId}/debtors/{filingRole}` request body: a
 * {@link DebtorBody} plus its {@link provenance}.
 *
 * **Whole, not partial.** The endpoint is a PUT and replaces the record, so
 * anything left out is gone rather than left alone. That is a consequence of
 * the provenance rule rather than a preference: "every populated field carries
 * provenance" can only be checked against a complete record, and a partial
 * write would have to merge against the stored copy and re-derive the rule
 * afterwards. The questionnaire holds the whole record client-side anyway, so
 * autosave sends it.
 *
 * **`tax_id` follows the same rule with one wrinkle.** The record is whole,
 * but the client never holds the whole number after a save — only its last
 * four — so a save that did not touch it echoes the {@link TaxIdView} it was
 * given and the API keeps the stored number ({@link TaxIdEntry}). Leaving it
 * out clears it, exactly as for any other field.
 */
export type PutDebtorRequest = In<typeof V.vDebtorDraft>;

/**
 * A debtor as both endpoints return it: identity, {@link provenance}, and
 * whatever of {@link DebtorBody} is populated.
 *
 * **Absent members are absent, not null.** On a progressive intake most of the
 * record is empty most of the time, and the API omits empty values — and empty
 * sub-objects and empty lists — entirely rather than sending a body of nulls.
 * This model mirrors that: a missing `name` means nothing in the name has been
 * filled in yet, and the key is genuinely not there.
 */
export type Debtor = Out<typeof V.vDebtor>;

/**
 * What {@link staffTypedProvenance} will walk.
 *
 * The union has three members and needs all three: an `interface` is **not**
 * assignable to `Record<string, unknown>` in TypeScript (only a type alias
 * gets an implicit index signature), so naming the record type alone would
 * reject the two shapes callers actually hold, and naming the two alone would
 * reject the loose objects a caller assembles from a form.
 */
export type DebtorBodyLike = PutDebtorRequest | Debtor | Readonly<Record<string, unknown>>;

/**
 * A `provenance` map that says "a person typed this" for every populated field
 * of `body` — the map an ordinary questionnaire save needs, without the caller
 * ever writing a path by hand.
 *
 * The API rejects any body where a populated field has no provenance entry, so
 * a client that does not build this map cannot save anything. Getting the walk
 * subtly wrong produces a 400 naming a path the caller never wrote, which is
 * close to undiagnosable from the app — which is why it lives here rather than
 * being reimplemented per client.
 *
 * ```ts
 * const body = { name: { given: 'Ada' } };
 * await client.putDebtor(caseId, 'debtor_1', { ...body, provenance: staffTypedProvenance(body) });
 * ```
 *
 * `staff_typed` needs no confirmation — the person typing it *is* the
 * confirmation. For a value that came from extraction or an import, write that
 * entry yourself: it needs a `confirmed_by` and a `confirmed_at`, and inventing
 * those would defeat the rule this helper exists to satisfy.
 *
 * Identity and the provenance map itself are skipped, exactly as
 * `debtor_body()` skips them server-side, so a {@link Debtor} fetched from the
 * API can be handed straight back in.
 *
 * **This walk is duplicated from the server on purpose.** `populated_paths` in
 * `core/provenance.py` is the authority and re-runs on every write, so the two
 * can only disagree by rejecting a request — never by storing something
 * unattributed. It is copied here so the caller does not have to guess, and
 * the two must be changed together; the tests alongside this package mirror
 * the server's own, case for case, so a divergence fails here first.
 *
 * @throws Error — before any request — when a key is not a legal field name
 * (`[a-z][a-z0-9_]*`), because no provenance path could ever describe it. The
 * API answers 400 for the same body; failing here names the key.
 */
export function staffTypedProvenance(body: DebtorBodyLike): Record<string, ProvenanceEntry> {
  const entries: Record<string, ProvenanceEntry> = {};
  for (const path of populatedPaths(caseDataOf(body))) {
    entries[path] = { source: 'staff_typed' };
  }
  return entries;
}

/**
 * A `provenance` map that says "copied from the firm's creditor library" for
 * every populated field of `body` (issue 13.9 / #350) — the map a case
 * creditor built from a library pick needs, the same walk
 * {@link staffTypedProvenance} does with `source: 'library'` and
 * {@link libraryCreditorId} recorded on every entry.
 *
 * `library` needs no `confirmed_by`/`confirmed_at`: a person chose the entry,
 * which is the same kind of act as typing the value themselves.
 *
 * ```ts
 * const body = { name: creditor.name, address: creditor.address };
 * await client.addCaseEntity(caseId, 'creditors', {
 *   ...body,
 *   provenance: libraryProvenance(body, creditor.id),
 * });
 * ```
 */
export function libraryProvenance(
  body: DebtorBodyLike,
  libraryCreditorId: string,
): Record<string, ProvenanceEntry> {
  const entries: Record<string, ProvenanceEntry> = {};
  for (const path of populatedPaths(caseDataOf(body))) {
    entries[path] = { source: 'library', library_creditor_id: libraryCreditorId };
  }
  return entries;
}

/**
 * The `provenance` map for a whole-record save of `body` that EDITS a record
 * the caller loaded as `previous`: every populated field whose value is still
 * the one `previous` held keeps the entry `previous` carried for it; every
 * field the person changed or added becomes `staff_typed`.
 *
 * {@link staffTypedProvenance} is right for a record a person typed from
 * scratch, and wrong for one that arrived with provenance of its own — a
 * debtor copied from the firm's client (ADR 0022) says `client` on every
 * copied field, and re-stamping the whole record `staff_typed` on the first
 * autosave would erase that for fields nobody touched. The data model's rule
 * is that a field keeps its provenance until a human changes THAT field; this
 * is the rule, per path. The API enforces the `client` half of it — a
 * `client` entry on a changed value is refused — so a caller that sends
 * {@link staffTypedProvenance}'s map loses the copy's attribution, and one
 * that echoes `previous.provenance` whole is refused.
 *
 * "Still the value" compares the field's value at its path — list elements
 * by their `id`, as the paths address them. The tax ID compares as its kind
 * and last four; a number typed into it is always a change.
 *
 * ```ts
 * await client.putDebtor(caseId, role, { ...body, provenance: revisedProvenance(body, loaded) });
 * ```
 */
export function revisedProvenance(
  body: DebtorBodyLike,
  previous: DebtorBodyLike | undefined,
): Record<string, ProvenanceEntry> {
  const kept: Readonly<Record<string, unknown>> =
    isPlainObject(previous) && isPlainObject(previous.provenance) ? previous.provenance : {};
  const before = previous === undefined ? undefined : caseDataOf(previous, taxIdIdentity);
  const after = caseDataOf(body, taxIdIdentity);
  const entries: Record<string, ProvenanceEntry> = {};
  for (const path of populatedPaths(after)) {
    const entry = kept[path];
    const unchanged =
      before !== undefined &&
      isPlainObject(entry) &&
      JSON.stringify(valueAt(before, path)) === JSON.stringify(valueAt(after, path));
    entries[path] = unchanged ? (entry as unknown as ProvenanceEntry) : { source: 'staff_typed' };
  }
  return entries;
}

/**
 * A case-entity body as it goes on the wire: `null`, `undefined` and empty
 * lists/objects left out at every depth, so a progressive intake's empty
 * fields are absent rather than sent. Provenance entries lose only their
 * nulls — the server's `provenance_json` drops nothing else, so an empty
 * locator survives a round trip — and an empty map is left out.
 */
export function caseEntityBodyToJson(body: object): Record<string, unknown> {
  const { provenance, ...rest } = body as { provenance?: Readonly<Record<string, object>> | null };
  const json = (pruneJsonValue(rest) as Record<string, unknown> | undefined) ?? {};
  const entries = Object.entries(provenance ?? {});
  if (entries.length > 0) {
    json.provenance = Object.fromEntries(
      entries.map(([path, entry]) => [
        path,
        Object.fromEntries(Object.entries(entry).filter(([, value]) => value != null)),
      ]),
    );
  }
  return json;
}

/**
 * The recursive half of {@link caseEntityBodyToJson}. `null` is treated as
 * absent alongside `undefined` — the server stores neither — and `false` and
 * `0` survive, because they are answers.
 */
function pruneJsonValue(value: unknown): unknown {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (Array.isArray(value)) {
    const members = value.map(pruneJsonValue);
    return members.length === 0 ? undefined : members;
  }
  if (isPlainObject(value)) {
    const built: Record<string, unknown> = {};
    for (const [key, member] of Object.entries(value)) {
      const pruned = pruneJsonValue(member);
      if (pruned !== undefined) {
        built[key] = pruned;
      }
    }
    return Object.keys(built).length === 0 ? undefined : built;
  }
  return value;
}

/**
 * A debtor body as it goes on the wire: pruned like a case entity
 * ({@link caseEntityBodyToJson}), the record's server-owned keys left out so
 * a stored debtor can be PUT straight back, and the tax id reduced to what
 * the API receives — the digits when typed, else the last four that keep a
 * stored number, else nothing (see `taxIdToJson`).
 */
export function debtorBodyToJson(body: PutDebtorRequest): Record<string, unknown> {
  const {
    id: _id,
    case_id: _caseId,
    filing_role: _filingRole,
    created_at: _createdAt,
    updated_at: _updatedAt,
    ...draft
  } = body as Record<string, unknown>;
  return caseEntityBodyToJson({ ...draft, tax_id: taxIdToJson(body.tax_id ?? undefined) });
}

/** The tax ID as the API receives it: the digits when typed, else the last
 * four that keep a stored number; `undefined` when there is neither. */
function taxIdToJson(taxId: TaxIdEntry | undefined): Record<string, unknown> | undefined {
  if (taxId === undefined) {
    return undefined;
  }
  if (taxId.value !== undefined && taxId.value !== null && taxId.value !== '') {
    return { kind: taxId.kind, value: taxId.value };
  }
  if (taxId.last_four !== undefined && taxId.last_four !== null && taxId.last_four !== '') {
    return { kind: taxId.kind, last_four: taxId.last_four };
  }
  return undefined;
}

/** The tax ID as {@link revisedProvenance} compares it: kind and last four,
 * or — when digits are being sent — the digits, which no loaded record holds. */
function taxIdIdentity(sent: Record<string, unknown>): string {
  return typeof sent.value === 'string'
    ? `typed:${sent.value}`
    : `${String(sent.kind)}:${String(sent.last_four)}`;
}

const PATH_SEGMENT_RE = /^([a-z][a-z0-9_]*)(?:\[([A-Za-z0-9_-]+)\])?$/;

/** The value a provenance path addresses in `record` — `value_at` in
 * `core/provenance.py`, and the inverse of {@link populatedPaths}. */
function valueAt(record: unknown, path: string): unknown {
  let current: unknown = record;
  for (const segment of path.split('.')) {
    const match = PATH_SEGMENT_RE.exec(segment);
    if (match === null || !isPlainObject(current)) {
      return undefined;
    }
    current = current[match[1] as string];
    const id = match[2];
    if (id !== undefined) {
      current = Array.isArray(current)
        ? current.find((element) => isPlainObject(element) && element.id === id)
        : undefined;
    }
  }
  return current;
}

// Stamped by the server or already the record's address, so there is nothing
// to record the origin of. The same six keys `debtor_body()` drops.
const NOT_CASE_DATA: readonly string[] = [
  'id',
  'case_id',
  'filing_role',
  'created_at',
  'updated_at',
  'provenance',
];

function caseDataOf(
  body: DebtorBodyLike,
  taxIdAs: (sent: Record<string, unknown>) => unknown = () => 'present',
): unknown {
  if (!isPlainObject(body)) {
    return body;
  }
  const caseData = Object.fromEntries(
    Object.entries(body).filter(([key]) => !NOT_CASE_DATA.includes(key)),
  );
  // THE ONE EXCEPTION TO THE WALK, mirrored from `parse_debtor` server-side:
  // the tax id is ONE field for provenance — the path `tax_id`, never
  // `tax_id.kind` and `tax_id.value` — because the kind and the digits are
  // one identifier entered in one act, and the last-four echo a client sends
  // to keep a stored number is not a fact of its own. Walking the object
  // would mint two paths the API then refuses as unattributed. It counts as
  // populated exactly when `taxIdToJson` would send it, so the map and the
  // body cannot disagree.
  if ('tax_id' in caseData) {
    const sent = isPlainObject(caseData.tax_id)
      ? taxIdToJson(caseData.tax_id as unknown as TaxIdEntry)
      : undefined;
    if (sent === undefined) {
      delete caseData.tax_id;
    } else {
      caseData.tax_id = taxIdAs(sent);
    }
  }
  return caseData;
}

/** A field path segment. Note the lower-case start: `SSN` and `legalName` are not names. */
const FIELD_NAME_RE = /^[a-z][a-z0-9_]*$/;

/** What a list element's `id` has to look like to be usable as an address. */
const ADDRESSABLE_ID_RE = /^[A-Za-z0-9_-]+$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Every field path in `record` that actually holds a value — the TypeScript
 * half of `populated_paths` in `core/provenance.py`. See
 * {@link staffTypedProvenance} for why it is duplicated.
 *
 * The definition of "populated" is the whole of it:
 *
 * - `null` and `undefined` are absent. Most of a progressive intake is empty
 *   most of the time, and requiring provenance for nothing would make an empty
 *   record unsavable.
 * - An empty string, list or object is **also** absent. A field the user
 *   cleared has no origin to record, and demanding one would mean writing
 *   provenance for the act of deleting.
 * - `false` and `0` are **present**. They are answers — "no, I do not rent my
 *   residence" is a fact someone asserted, and exactly the kind of answer an
 *   extraction can get wrong. A `if (!value)` here is the classic bug this
 *   note exists to prevent, and there is a test named after it on both sides.
 *
 * Nested objects recurse into dotted paths; lists recurse into their elements
 * addressed by the element's own `id`, so a reorder does not move provenance
 * onto a different value. That `id` is never itself emitted: it *is* the
 * address, and asking where an address came from is not a question about the
 * case.
 */
function populatedPaths(record: unknown, prefix = ''): string[] {
  const paths: string[] = [];

  if (isPlainObject(record)) {
    for (const [key, value] of Object.entries(record)) {
      // The element's own id, already spent as the address in `prefix`.
      if (key === 'id' && prefix.endsWith(']')) {
        continue;
      }
      if (!FIELD_NAME_RE.test(key)) {
        // Loud, and here rather than at the API: a key like `legalName` or
        // `1099_income` would otherwise mint a REQUIRED path that the server's
        // provenance parser then refuses as a key, and no payload could
        // satisfy both.
        throw new Error(
          `"${prefix === '' ? key : `${prefix}.${key}`}" is not a field name, so nothing can ` +
            'record where it came from',
        );
      }
      paths.push(...populatedPaths(value, prefix === '' ? key : `${prefix}.${key}`));
    }
    return paths;
  }

  if (typeof record === 'string') {
    return record === '' || prefix === '' ? [] : [prefix];
  }

  if (Array.isArray(record)) {
    // Decided BEFORE walking. Returning the moment an element without a usable
    // id turned up would silently discard the paths already collected from the
    // elements before it, so a list of one good element and one bad one would
    // behave differently depending on the ORDER of the two.
    const addressed: { readonly element: unknown; readonly id: string }[] = [];
    for (const element of record) {
      const id: unknown = isPlainObject(element) ? element.id : undefined;
      if (typeof id !== 'string' || !ADDRESSABLE_ID_RE.test(id)) {
        // No stable address for the elements, so the list is attributed whole
        // rather than indexed by position — a positional path would reattach
        // provenance to a different value on the next reorder.
        return prefix === '' ? [] : [prefix];
      }
      addressed.push({ element, id });
    }
    for (const { element, id } of addressed) {
      paths.push(...populatedPaths(element, `${prefix}[${id}]`));
    }
    return paths;
  }

  if (record === null || record === undefined) {
    return [];
  }
  // Numbers and booleans land here — `false` and `0` included, deliberately.
  return prefix === '' ? [] : [prefix];
}

// ---------------------------------------------------------------------------
// The generic case collections (issue #249): creditors, claims, assets,
// employments, income summaries, households, expenses, dependents, codebtors
// and SOFA entries. Mirrors services/api/src/insolvia_api/core/
// {case_entities,case_collections,creditors,claims,assets,income,expenses,
// codebtors,sofa}.py.
//
// The bodies are typed as interfaces (compile-time) while the enums below are
// exported as VALUES — each one is a picker in the questionnaire, the same
// argument the debtor enums make. The provenance rules are identical to the
// debtor's: every populated field carries an entry, machine-supplied values
// must be confirmed, and {@link staffTypedProvenance} builds the ordinary map.
// ---------------------------------------------------------------------------

/** 106D/E/F's claim classes — which schedule a claim prints on. */
export const CLAIM_CLASSES = ['secured', 'priority_unsecured', 'nonpriority_unsecured'] as const;
export type ClaimClass = (typeof CLAIM_CLASSES)[number];

/** 106D line 2's "check all that apply". `other` carries `lien_nature_other`. */
export const LIEN_NATURES = ['agreement', 'statutory', 'judgment', 'other'] as const;
export type LienNature = (typeof LIEN_NATURES)[number];

/** The three priority categories printed on 106E/F, plus `other`. */
export const PRIORITY_TYPES = [
  'domestic_support',
  'tax_and_government',
  'death_or_injury_while_intoxicated',
  'other',
] as const;
export type PriorityType = (typeof PRIORITY_TYPES)[number];

/** 106E/F Part 2's type line. `other` carries `nonpriority_type_other`. */
export const NONPRIORITY_TYPES = [
  'student_loan',
  'separation_or_divorce',
  'pension_or_profit_sharing',
  'other',
] as const;
export type NonpriorityType = (typeof NONPRIORITY_TYPES)[number];

/**
 * B108's four boxes for one item of collateral (issue #345) — the debtor's
 * Statement of Intention, stored on the secured claim. The three `retain_*`
 * members are the form's own split of "retain"; `retain_other` carries its
 * explanation in `intention_explanation`.
 */
export const INTENTIONS = [
  'surrender',
  'retain_redeem',
  'retain_reaffirm',
  'retain_other',
] as const;
export type Intention = (typeof INTENTIONS)[number];

/**
 * The "which debtor" column that recurs across the schedules — who incurred a
 * claim, who owns an asset. One vocabulary, verbatim from the forms.
 */
export const DEBTOR_ATTRIBUTION = [
  'debtor_1',
  'debtor_2',
  'both',
  'at_least_one_plus_another',
] as const;
export type DebtorAttribution = (typeof DEBTOR_ATTRIBUTION)[number];

/** The 106A/B line set, named for what the line asks about, never numbered. */
export const ASSET_CATEGORIES = [
  'real_property',
  'vehicle',
  'watercraft_aircraft_or_recreational_vehicle',
  'household_goods',
  'electronics',
  'collectibles',
  'sports_and_hobby_equipment',
  'firearms',
  'clothes',
  'jewelry',
  'non_farm_animals',
  'other_personal_or_household',
  'cash',
  'deposits_of_money',
  'bonds_and_mutual_funds',
  'non_publicly_traded_stock_and_business_interests',
  'government_and_corporate_bonds',
  'retirement_accounts',
  'security_deposits_and_prepayments',
  'annuities',
  'education_accounts',
  'trusts_and_future_interests',
  'intellectual_property',
  'licenses_and_franchises',
  'money_owed_to_you',
  'family_support_owed',
  'other_amounts_owed',
  'insurance_policy_interests',
  'property_due_from_a_death',
  'claims_against_third_parties',
  'other_contingent_and_unliquidated_claims',
  'other_financial_assets',
  'accounts_receivable',
  'office_equipment',
  'machinery_and_tools_of_trade',
  'inventory',
  'partnership_and_joint_venture_interests',
  'customer_lists_and_intangibles',
  'other_business_property',
  'farm_animals',
  'crops',
  'farm_and_fishing_equipment',
  'farm_and_fishing_supplies',
  'other_farm_property',
  'other_property_not_listed',
] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

/** 106A/B Part 1's real-property "check all that apply". */
export const PROPERTY_TYPES = [
  'single_family_home',
  'duplex_or_multi_unit',
  'condominium_or_cooperative',
  'manufactured_or_mobile_home',
  'land',
  'investment_property',
  'timeshare',
  'other',
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

/** 106I Part 1's employment box. */
export const EMPLOYMENT_STATUSES = ['employed', 'not_employed'] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

/**
 * Dated non-wage receipts — B122A-1's line taxonomy plus the
 * § 101(10A)(B)(ii) EXCLUDED kinds, mirrored from core/income.py. Excluded
 * kinds are stored like any receipt; the CMI derivation shows the exclusion.
 */
export const OTHER_INCOME_CATEGORIES = [
  'alimony_maintenance',
  'household_contributions',
  'business',
  'rental',
  'interest_dividends_royalties',
  'unemployment',
  'pension_retirement',
  'other',
] as const;
export const EXCLUDED_INCOME_CATEGORIES = [
  'social_security_act_benefit',
  'veterans_disability_compensation',
  'war_crime_victim_payment',
  'terrorism_victim_payment',
] as const;
export type OtherIncomeCategory =
  (typeof OTHER_INCOME_CATEGORIES)[number] | (typeof EXCLUDED_INCOME_CATEGORIES)[number];

/** Which of 106J's two schedules a household row is: 106J or 106J-2. */
export const WHICH_HOUSEHOLDS = ['main', 'debtor_2_separate'] as const;
export type WhichHousehold = (typeof WHICH_HOUSEHOLDS)[number];

/** The 106J line set, named for what the line asks about, never numbered. */
export const EXPENSE_CATEGORIES = [
  'rent_or_home_ownership',
  'real_estate_taxes',
  'property_insurance',
  'home_maintenance',
  'homeowners_association_dues',
  'additional_mortgage_payments',
  'electricity_heat_gas',
  'water_sewer_garbage',
  'telephone_and_internet',
  'other_utilities',
  'food_and_housekeeping',
  'childcare_and_education',
  'clothing_and_laundry',
  'personal_care',
  'medical_and_dental',
  'transportation',
  'entertainment_and_recreation',
  'charitable_contributions',
  'life_insurance',
  'health_insurance',
  'vehicle_insurance',
  'other_insurance',
  'taxes',
  'vehicle_installment_payments',
  'other_installment_payments',
  'alimony_and_support_payments',
  'support_of_others',
  'other_property_mortgages',
  'other_property_taxes',
  'other_property_insurance',
  'other_property_maintenance',
  'other_property_association_dues',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/**
 * B107's entry types — the closed enum behind `sofa_entries`. Named for what
 * the question asks about, never numbered: the annual form cycle renumbers.
 * The payload SHAPES are owned by `core/sofa.py` server-side; the client
 * carries them as {@link SofaPayload} and the API validates every field.
 */
export const SOFA_ENTRY_TYPES = [
  'marital_status',
  'prior_address',
  'community_property_residence',
  'income_by_period',
  'consumer_debt_declaration',
  'creditor_payment',
  'insider_payment',
  'insider_benefit_payment',
  'lawsuit',
  'repossession',
  'setoff',
  'receivership',
  'gift',
  'charitable_contribution',
  'loss',
  'consultant_payment',
  'creditor_assistance_payment',
  'property_transfer',
  'self_settled_trust',
  'closed_account',
  'safe_deposit_box',
  'storage_unit',
  'held_for_another',
  'environmental_notice',
  'environmental_proceeding',
  'business_connection',
  'financial_statement_issued',
] as const;
export type SofaEntryType = (typeof SOFA_ENTRY_TYPES)[number];

/**
 * A dollar amount on the wire: a fixed-scale decimal CARRIED AS A STRING,
 * `"1200.00"`. Never a number — a JSON number has been through the sender's
 * binary floating point, which is the corruption the string exists to
 * prevent. The API canonicalises to two decimal places and rejects negatives.
 */
export type Money = string;

/** A calendar date, `YYYY-MM-DD` — no time, no zone. The API parses it. */
export type FormDate = string;

/** One deduplicated name-and-address for the creditor matrix. */
export type CreditorBody = In<typeof V.vCreditorDraft>;

/**
 * 106D Part 2 / 106E/F Part 3: someone else to be notified about a debt.
 * {@link id} is the client-chosen row id, required for the same reason
 * {@link OtherName.id} is: provenance addresses the row by it.
 */
export type NoticeParty = Out<typeof V.vNoticeParty>;

/**
 * One claim spanning 106D and both parts of 106E/F, discriminated by
 * {@link claim_class}. The class-specific members are accepted regardless of
 * the class (intake is progressive; the class may be decided last). The
 * unsecured portion of a secured claim and a priority claim's total are
 * arithmetic and never stored or sent — a secured claim's secured and
 * unsecured portions come back derived, from `getCaseLiens` and the
 * summary's `liens`, never from adding these fields up in a screen.
 */
export type ClaimBody = In<typeof V.vClaimDraft>;

/** One row of 106A/B. Both value boxes are stored; subtotals never are. */
export type AssetBody = In<typeof V.vAssetDraft>;

/** 106I Part 1: where a debtor works. */
export type EmploymentBody = In<typeof V.vEmploymentDraft>;

/** How often a stub says the debtor is paid — `PAY_FREQUENCIES` in core. */
export type PayFrequency = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'other';

/** 106I line 5's eight named lines — `DEDUCTION_CATEGORIES` in core. */
export type DeductionCategory =
  | 'tax'
  | 'mandatory_retirement'
  | 'voluntary_retirement'
  | 'retirement_loan_repayment'
  | 'insurance'
  | 'domestic_support'
  | 'union_dues'
  | 'other';

/**
 * One itemised deduction line on a stub. `id` is caller-chosen and required
 * — the same contract as a claim's notice parties, so provenance can address
 * `deductions[<id>].amount` across reorders.
 */
export type PayPeriodDeduction = Out<typeof V.vPayPeriodDeduction>;

/**
 * One paycheck — the dated history behind the means test's six-month
 * lookback (`pay_date` drives the window), written by pay-stub extraction
 * through the review flow. All three dates are distinct facts.
 */
export type PayPeriodRecordBody = In<typeof V.vPayPeriodRecordDraft>;

/**
 * 106I Part 2, one column per debtor. ENTERED AND CONFIRMED, NOT COMPUTED —
 * the form asks for an estimate of what income will be, and the derived lines
 * (gross, totals, take-home, combined) are never stored or sent.
 */
export type IncomeSummaryBody = In<typeof V.vIncomeSummaryDraft>;

/**
 * One dated non-wage receipt — CMI's other half (issue #100). `expenses`
 * belongs only to `business` and `rental` receipts (B122A-1 lines 5-6
 * subtract them, never below zero); the server refuses it elsewhere.
 */
export type OtherIncomeRecordBody = In<typeof V.vOtherIncomeRecordDraft>;

/** One B122A-2 line-3 (B122C-1 line-13) row; `id` is client-chosen and required (provenance). */
export type MaritalAdjustmentItem = Out<typeof V.vMaritalAdjustmentItem>;

/**
 * One B122C-2 line-43 row (issue #365): a special circumstance that justifies
 * an additional expense (§ 707(b)(2)(B)), which on the Chapter 13 form is a
 * deduction in the arithmetic. `id` is client-chosen and required.
 */
export type SpecialCircumstanceItem = Out<typeof V.vSpecialCircumstanceItem>;

/**
 * Which IRS ownership allowance a secured payment offsets (issue #349):
 * the home (B122A-2 line 9b), the first or second claimed vehicle (lines
 * 13b/13e), or none of them (line 33d, "other debts secured by your
 * property"). Mirrors `insolvia_core.means_test_inputs.SECURED_PAYMENT_BUCKETS`.
 */
export const SECURED_PAYMENT_BUCKETS = ['home', 'vehicle_1', 'vehicle_2', 'other'] as const;
export type SecuredPaymentBucket = (typeof SECURED_PAYMENT_BUCKETS)[number];

/**
 * One B122A-2 line-33d row; `id` is client-chosen and required (provenance).
 *
 * Widened by issue #349 so the row can be entered BESIDE the secured claim
 * it belongs to: `claim_id` keys it to that claim, `bucket` says which IRS
 * ownership line its payment offsets, and `cure_total` is the past-due
 * amount line 34 divides by 60. The engine sums the bucketed rows where the
 * single typed totals on the body are absent — never both.
 */
export type OtherSecuredPayment = Out<typeof V.vOtherSecuredPayment>;

export type MaritalFilingStatus = (typeof MARITAL_FILING_STATUSES)[number];

export type IncomeColumn = (typeof INCOME_COLUMNS)[number];

/**
 * Line 8's contention: unemployment compensation the debtor contends is a
 * Social Security Act benefit, its own override line (issue #349).
 */
export const UNEMPLOYMENT_AS_SSA = 'unemployment_as_ssa' as const;

/**
 * Every B122A-1 income line an override may name: the nine counted lines
 * (2-10), the § 101(10A)(B)(ii) exclusions, and the line-8 contention.
 * Mirrors `insolvia_core.means_test_inputs.INCOME_LINE_CATEGORIES`.
 */
export const INCOME_LINE_CATEGORIES = [
  'wages',
  ...OTHER_INCOME_CATEGORIES,
  ...EXCLUDED_INCOME_CATEGORIES,
  UNEMPLOYMENT_AS_SSA,
] as const;
export type IncomeLineCategory = (typeof INCOME_LINE_CATEGORIES)[number];

/**
 * One entered B122A-1 income line (issue #349), replacing what the dated
 * records derive for that column; `id` is client-chosen and required
 * (provenance). One row per column per line — the server refuses a second.
 */
export type IncomeLineOverride = Out<typeof V.vIncomeLineOverride>;

/**
 * B122A-2's entered figures (issue #101), one record per case — entered and
 * confirmed like the income summary. Fields are named for the line's
 * SUBJECT, not its number; every money member is a monthly amount unless
 * the name says otherwise. `vehicle_count` is at most 2 (the form's own
 * "2 or more"; the Local Standards publish no third column).
 *
 * Issue #349 added the screen's inputs: the marital status override, the
 * three household sizes (each absent = `people_under_65 +
 * people_65_or_older`), the three Form 122A-1Supp exemptions (any one
 * short-circuits the test), and the per-line income overrides.
 *
 * Issue #365 added the four answers the Chapter 13 forms ask on their own,
 * on the SAME record: the contention that the marital adjustment also
 * shortens the commitment period (B122C-1 line 19a), support income for
 * dependent children (B122C-2 line 40), qualified retirement deductions
 * (line 41) and the special-circumstance rows (line 43).
 */
export type MeansTestInputBody = In<typeof V.vMeansTestInputDraft>;

/**
 * A rate or a share in percent, carried as a string (`"8.5"` is eight and a
 * half per cent) for money's reason — `insolvia_core.fields.percentage`.
 * At most three places; the server stores it canonically (`"8.50"`).
 */
export type Percentage = string;

/**
 * Where a Chapter 13 plan's base payment comes from (issue #366): a typed
 * amount, Schedule J line 23c's net income, or the means test's B122C-2
 * line 45 disposable income. Mirrors `insolvia_core.plans.PAYMENT_SOURCES`.
 */
export const PLAN_PAYMENT_SOURCES = ['fixed', 'schedule_j_excess', 'disposable_income'] as const;
export type PlanPaymentSource = (typeof PLAN_PAYMENT_SOURCES)[number];

/**
 * A secured claim's treatment under the plan: cure the arrears and maintain
 * the contract (§ 1322(b)(5)), cram down to the collateral's value at a rate
 * (§ 1325(a)(5)(B)), or surrender (§ 1325(a)(5)(C)). Mirrors
 * `insolvia_core.plans.SECURED_TREATMENTS`.
 */
export const SECURED_TREATMENTS = ['cure_and_maintain', 'cramdown', 'surrender'] as const;
export type SecuredTreatmentKind = (typeof SECURED_TREATMENTS)[number];

/**
 * What general unsecured creditors receive: whatever is left (`pot`), a
 * promised percentage, or a promised amount. Mirrors
 * `insolvia_core.plans.UNSECURED_TREATMENTS`.
 */
export const UNSECURED_TREATMENTS = ['pot', 'percentage', 'amount'] as const;
export type UnsecuredTreatment = (typeof UNSECURED_TREATMENTS)[number];

/** From `start_month` on (1-based), the monthly payment is `monthly_payment`. */
export type PlanStepPayment = Out<typeof V.vStepPayment>;

/** A one-time payment into the plan in `month`. */
export type PlanLumpSum = Out<typeof V.vLumpSum>;

/**
 * How the plan treats one secured claim. `arrearage`,
 * `arrearage_interest_rate` and `maintenance_payment` (a conduit payment,
 * absent = paid directly) belong to a cure; `cramdown_value` (absent = the
 * derived secured portion) and `interest_rate` to a cramdown;
 * `monthly_payment` fixes the equal monthly payment for either (absent =
 * amortised over the term). `id` is client-chosen and required.
 */
export type PlanSecuredTreatment = Out<typeof V.vSecuredTreatment>;

/**
 * The Chapter 13 plan's proposal (issue 16.2 / #366), one record per case —
 * the preparer's confirmed choices only. Every figure the plan produces is
 * {@link PlanCalculation}, computed by the API and never stored.
 * `term_months` absent means the means test's commitment period; the
 * trustee's percentage is at most 10 (28 U.S.C. § 586(e)).
 */
export type PlanBody = In<typeof V.vPlanDraft>;

/** 106J Part 1's frame: which schedule, and the change narrative. */
export type HouseholdBody = In<typeof V.vHouseholdDraft>;

/** One 106J expense line: a row, not a column. */
export type ExpenseBody = In<typeof V.vExpenseDraft>;

/**
 * A 106J dependent. There is deliberately NO name member: the form does not
 * ask for dependents' names, and the API refuses one with a 400 rather than
 * dropping it.
 */
export type DependentBody = In<typeof V.vDependentDraft>;

/** 106H Part 2: who else is liable, and on which claims. */
export type CodebtorBody = In<typeof V.vCodebtorDraft>;

/**
 * 106C, one row: an exemption claimed on an asset. The amount is EITHER a
 * dollar figure OR the 100%-of-fair-market-value election — the API accepts
 * both while intake is in progress; the completeness gate flags a conflict.
 * The printed description and value are the referenced ASSET's, copied at
 * projection time and never stored here.
 */
export type ExemptionBody = In<typeof V.vExemptionDraft>;

/**
 * Form 108's assume/reject column (11 U.S.C. § 365) for a lease, stored on
 * the lease itself rather than a separate B108 record — see
 * {@link ContractLeaseBody.intention}.
 */
export const CONTRACT_LEASE_INTENTIONS = ['assume', 'reject'] as const;
export type ContractLeaseIntention = (typeof CONTRACT_LEASE_INTENTIONS)[number];

/** 106G, one row: an executory contract or unexpired lease. */
export type ContractLeaseBody = In<typeof V.vContractLeaseDraft>;

/** 106H line 2 / B107 Q3: the community-property spouse or former spouse. */
export type CommunityHouseholdMemberBody = In<typeof V.vCommunityHouseholdMemberDraft>;

/**
 * A SOFA payload's members, typed loosely on the wire. The per-type shapes
 * are owned and validated by `core/sofa.py` server-side — the one dispatch
 * table — and re-declaring all twenty-seven here would be a second copy of
 * that contract with no second reader yet. The intake UI narrows what it
 * renders per {@link SofaEntryType}.
 */
export type SofaPayload = Readonly<Record<string, unknown>>;

/** One B107 answer: a typed row in the single SOFA table. */
export type SofaEntryBody = In<typeof V.vSofaEntryDraft>;

// ── B101's entities (issue #93) — mirrored from core/petitions.py ──

/** B101 line 8 — how the filing fee will be handled (→ Forms 103A/103B). */
export const FEE_HANDLING = ['full', 'installments', 'waiver'] as const;
export type FeeHandling = (typeof FEE_HANDLING)[number];

/** B101 line 12's business-type choice. */
export const BUSINESS_TYPES = [
  'health_care_business',
  'single_asset_real_estate',
  'stockbroker',
  'commodity_broker',
  'none_of_the_above',
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/** B101 line 13, including the Subchapter V election. */
export const SMALL_BUSINESS_STATUSES = [
  'not_filing_under_chapter_11',
  'chapter_11_not_small_business',
  'chapter_11_small_business',
  'chapter_11_subchapter_v',
] as const;
export type SmallBusinessStatus = (typeof SMALL_BUSINESS_STATUSES)[number];

/** B101 line 16. `other` carries the explanation in `debt_character_other`. */
export const DEBT_CHARACTERS = ['consumer', 'business', 'other'] as const;
export type DebtCharacter = (typeof DEBT_CHARACTERS)[number];

/** B101 line 18's printed brackets, self-selected by the debtor. */
export const ESTIMATED_CREDITORS_BANDS = [
  '1_49',
  '50_99',
  '100_199',
  '200_999',
  '1000_5000',
  '5001_10000',
  '10001_25000',
  '25001_50000',
  '50001_100000',
  'more_than_100000',
] as const;
export type EstimatedCreditorsBand = (typeof ESTIMATED_CREDITORS_BANDS)[number];

/** B101 lines 19 and 20 share one dollar-bracket scale. */
export const ESTIMATED_DOLLAR_BANDS = [
  '0_50000',
  '50001_100000',
  '100001_500000',
  '500001_1000000',
  '1000001_10000000',
  '10000001_50000000',
  '50000001_100000000',
  '100000001_500000000',
  '500000001_1000000000',
  '1000000001_10000000000',
  '10000000001_50000000000',
  'more_than_50000000000',
] as const;
export type EstimatedDollarBand = (typeof ESTIMATED_DOLLAR_BANDS)[number];

/** Part 7's two signer kinds; a preparer triggers Form 119. */
export const FILING_PROFESSIONAL_ROLES = ['attorney', 'bankruptcy_petition_preparer'] as const;
export type FilingProfessionalRole = (typeof FILING_PROFESSIONAL_ROLES)[number];

/** B101 line 14: property needing immediate attention. */
export type HazardousProperty = Out<typeof V.vHazardousProperty>;

/**
 * B101's Part 2–6 case-level answers. ONE per case by meaning — churned
 * during intake, untouched afterwards — though stored as a generic
 * collection; the pre-filing completeness gate flags a duplicate.
 */
export type PetitionBody = In<typeof V.vPetitionDraft>;

/** B101 line 9: a bankruptcy filed within the last 8 years. */
export type PriorCaseBody = In<typeof V.vPriorCaseDraft>;

/** B101 line 10: a pending case by a spouse, partner, or affiliate. */
export type RelatedCaseBody = In<typeof V.vRelatedCaseDraft>;

/** B101 line 12: a business the debtor runs as a sole proprietor. */
export type SoleProprietorshipBody = In<typeof V.vSoleProprietorshipDraft>;

/**
 * B101 Part 7: the attorney block, or a bankruptcy petition preparer.
 * The name is four discrete parts like every person name — the form prints
 * one line, and composing it is the forms engine's job.
 */
export type FilingProfessionalBody = In<typeof V.vFilingProfessionalDraft>;

/** B2030 items 2 and 3: who paid, and who will pay, the attorney's fee. */
export type CompensationSource = 'debtor' | 'other';

/**
 * The URL segment and listing key of each generic collection, and the body
 * each one carries. `debtors` and `documents` are deliberately not here —
 * they have their own endpoints and their own shapes.
 */
export interface CaseCollections {
  readonly creditors: In<typeof V.vCreditorDraft>;
  readonly claims: In<typeof V.vClaimDraft>;
  readonly assets: In<typeof V.vAssetDraft>;
  readonly employments: In<typeof V.vEmploymentDraft>;
  readonly pay_period_records: In<typeof V.vPayPeriodRecordDraft>;
  readonly income_summaries: In<typeof V.vIncomeSummaryDraft>;
  readonly households: In<typeof V.vHouseholdDraft>;
  readonly expenses: In<typeof V.vExpenseDraft>;
  readonly dependents: In<typeof V.vDependentDraft>;
  readonly codebtors: In<typeof V.vCodebtorDraft>;
  readonly sofa_entries: In<typeof V.vSofaEntryDraft>;
  readonly petitions: In<typeof V.vPetitionDraft>;
  readonly prior_cases: In<typeof V.vPriorCaseDraft>;
  readonly related_cases: In<typeof V.vRelatedCaseDraft>;
  readonly sole_proprietorships: In<typeof V.vSoleProprietorshipDraft>;
  readonly filing_professionals: In<typeof V.vFilingProfessionalDraft>;
  readonly exemptions: In<typeof V.vExemptionDraft>;
  readonly contract_leases: In<typeof V.vContractLeaseDraft>;
  readonly community_household_members: In<typeof V.vCommunityHouseholdMemberDraft>;
  readonly other_income_records: In<typeof V.vOtherIncomeRecordDraft>;
  readonly means_test_inputs: In<typeof V.vMeansTestInputDraft>;
  readonly plans: In<typeof V.vPlanDraft>;
}

/** A collection's URL segment: `creditors`, `claims`, … */
export type CaseCollection = keyof CaseCollections;

/** Every collection, as a runtime list — mirrors `core/case_collections.py`. */
export const CASE_COLLECTIONS = [
  'creditors',
  'claims',
  'assets',
  'employments',
  'pay_period_records',
  'income_summaries',
  'households',
  'expenses',
  'dependents',
  'codebtors',
  'sofa_entries',
  'petitions',
  'prior_cases',
  'related_cases',
  'sole_proprietorships',
  'filing_professionals',
  'exemptions',
  'contract_leases',
  'community_household_members',
  'other_income_records',
  'means_test_inputs',
  'plans',
] as const satisfies readonly CaseCollection[];

/**
 * The body of a POST or PUT to a generic collection: the collection's body
 * plus its {@link ProvenanceMap}. Whole, not partial — the endpoints replace
 * the record, for the same invariant-1 reason {@link PutDebtorRequest}
 * states. Build the ordinary provenance with {@link staffTypedProvenance}.
 *
 * `amended` (issue #370) is a GENERIC entity attribute, not part of any one
 * collection's own body — `core/case_entities.py`'s module explains why.
 * Optional here and omitted when absent, per this package's own rule; the
 * server refuses `true` with a 409 unless the case is `filed`, and a PUT
 * that omits it keeps the stored flag rather than clearing it.
 */
export type CaseEntityRequest<C extends CaseCollection> = CaseCollections[C];

/**
 * A stored record as every entity endpoint returns it: server-stamped
 * identity, an always-present `provenance` map, and whatever of the body is
 * populated — absent members are absent, never null, exactly as on
 * {@link Debtor}.
 */
export type CaseEntity<C extends CaseCollection> = v.InferOutput<
  (typeof CASE_ENTITY_SCHEMAS)[C]['entity']
>;

/**
 * Each collection's generated validators: a stored record, and its listing
 * unwrapped from the `{"<collection>": [...]}` envelope. The client checks
 * every entity response against these, and {@link CaseEntity} is their type.
 */
export const CASE_ENTITY_SCHEMAS = {
  creditors: {
    entity: V.vCreditor,
    list: v.pipe(
      V.vCreditors,
      v.transform((body) => body.creditors),
    ),
  },
  claims: {
    entity: V.vClaim,
    list: v.pipe(
      V.vClaims,
      v.transform((body) => body.claims),
    ),
  },
  assets: {
    entity: V.vAsset,
    list: v.pipe(
      V.vAssets,
      v.transform((body) => body.assets),
    ),
  },
  employments: {
    entity: V.vEmployment,
    list: v.pipe(
      V.vEmployments,
      v.transform((body) => body.employments),
    ),
  },
  pay_period_records: {
    entity: V.vPayPeriodRecord,
    list: v.pipe(
      V.vPayPeriodRecords,
      v.transform((body) => body.pay_period_records),
    ),
  },
  income_summaries: {
    entity: V.vIncomeSummary,
    list: v.pipe(
      V.vIncomeSummaries,
      v.transform((body) => body.income_summaries),
    ),
  },
  households: {
    entity: V.vHousehold,
    list: v.pipe(
      V.vHouseholds,
      v.transform((body) => body.households),
    ),
  },
  expenses: {
    entity: V.vExpense,
    list: v.pipe(
      V.vExpenses,
      v.transform((body) => body.expenses),
    ),
  },
  dependents: {
    entity: V.vDependent,
    list: v.pipe(
      V.vDependents,
      v.transform((body) => body.dependents),
    ),
  },
  codebtors: {
    entity: V.vCodebtor,
    list: v.pipe(
      V.vCodebtors,
      v.transform((body) => body.codebtors),
    ),
  },
  sofa_entries: {
    entity: V.vSofaEntry,
    list: v.pipe(
      V.vSofaEntries,
      v.transform((body) => body.sofa_entries),
    ),
  },
  petitions: {
    entity: V.vPetition,
    list: v.pipe(
      V.vPetitions,
      v.transform((body) => body.petitions),
    ),
  },
  prior_cases: {
    entity: V.vPriorCase,
    list: v.pipe(
      V.vPriorCases,
      v.transform((body) => body.prior_cases),
    ),
  },
  related_cases: {
    entity: V.vRelatedCase,
    list: v.pipe(
      V.vRelatedCases,
      v.transform((body) => body.related_cases),
    ),
  },
  sole_proprietorships: {
    entity: V.vSoleProprietorship,
    list: v.pipe(
      V.vSoleProprietorships,
      v.transform((body) => body.sole_proprietorships),
    ),
  },
  filing_professionals: {
    entity: V.vFilingProfessional,
    list: v.pipe(
      V.vFilingProfessionals,
      v.transform((body) => body.filing_professionals),
    ),
  },
  exemptions: {
    entity: V.vExemption,
    list: v.pipe(
      V.vExemptions,
      v.transform((body) => body.exemptions),
    ),
  },
  contract_leases: {
    entity: V.vContractLease,
    list: v.pipe(
      V.vContractLeases,
      v.transform((body) => body.contract_leases),
    ),
  },
  community_household_members: {
    entity: V.vCommunityHouseholdMember,
    list: v.pipe(
      V.vCommunityHouseholdMembers,
      v.transform((body) => body.community_household_members),
    ),
  },
  other_income_records: {
    entity: V.vOtherIncomeRecord,
    list: v.pipe(
      V.vOtherIncomeRecords,
      v.transform((body) => body.other_income_records),
    ),
  },
  means_test_inputs: {
    entity: V.vMeansTestInput,
    list: v.pipe(
      V.vMeansTestInputs,
      v.transform((body) => body.means_test_inputs),
    ),
  },
  plans: {
    entity: V.vPlan,
    list: v.pipe(
      V.vPlans,
      v.transform((body) => body.plans),
    ),
  },
} as const satisfies Record<CaseCollection, { entity: v.GenericSchema; list: v.GenericSchema }>;

// ---------------------------------------------------------------------------
// Notes (issue 14.5 / #357) — free-text notes on a case, or anchored to one
// of its forms. Not a {@link CaseCollection}: `debtors` and `documents`
// aren't either, for the same kind of reason — `core/notes.py` (the server)
// says a note needs its own endpoints because the author is server-stamped
// (never sent by the client, so it is not on {@link NoteRequest}) and a note
// is editable only by its author or a firm admin, neither of which the
// generic collection routes can express.
//
// SNAKE_CASE, like {@link Debtor} and unlike everything else in this file —
// see that section's comment for why: the wire is mirrored, not smoothed.
// `note_json` (`insolvia_core.notes`) emits `case_id`, `created_at`,
// `author_subject` — and, unlike every {@link CaseEntity}, no `provenance`
// key at all: a note is not case data printed on a form, so it carries none.
// ---------------------------------------------------------------------------

/** The client-supplied half of a note: everything but its server identity
 * and its server-stamped author. Used for both create and edit — there is no
 * partial update, the same PUT-replaces-whole rule {@link PutDebtorRequest}
 * follows. */
export type NoteRequest = In<typeof V.vNoteDraft>;

/**
 * A note as every note endpoint returns it: server identity, the author
 * snapshot captured at write, and whatever of {@link NoteRequest} is
 * populated. Absent members are absent, never null — the same rule
 * {@link Debtor} follows.
 */
export type Note = Out<typeof V.vNote>;

/**
 * One reason a case cannot assemble its filing packet as it stands.
 *
 * `source` says where the fix belongs: a collection name (`"claims"`,
 * `"households"`), `"case"` or `"debtors"` for the two non-generic records, or
 * a form series id (`"form/b101"`) when a projection is what refuses. `itemId`
 * names the record when one record owns the fix, and `field` is the body path
 * the entity endpoints validate — so a screen can send someone to the exact
 * input rather than to "the case is incomplete". Both are absent, never null,
 * where the problem belongs to a whole collection.
 *
 * The same shape the `packet_assembly` job reports when it refuses, because it
 * is the same gate: see {@link CaseSummary.readyToFile}.
 */
export type CaseProblem = Out<typeof V.vProblem>;

/**
 * What a case is worth and what it owes — **every figure a decimal STRING**.
 *
 * Strings and not numbers, all the way from the server: these are amounts on a
 * bankruptcy filing, and JSON numbers arrive as IEEE doubles where `1234.05`
 * does not survive the trip. The same reason the domain stores a claim's
 * `amount` as a string.
 *
 * **Do not add these up in a client.** They are already the totals, computed
 * from the same functions the official forms print from — `secured` is what
 * B106D's Column A totals, the unsecured pair is B106E/F lines 6e and 6j, and
 * the asset pair is B106A/B lines 55 and 62. A second sum computed in a screen
 * is a second answer to "what does this debtor owe", and the two agree only
 * until somebody edits one.
 */
export type CaseTotals = Out<typeof V.vCaseTotals>;

/** Whether a claim's unsecured portion was derived or typed by a preparer. */
export type UnsecuredSource = (typeof UNSECURED_SOURCES)[number];

/**
 * One secured claim's collateral, resolved, and its two portions — the
 * server's `core/liens.py` figures (issue #345), the same ones B106D's
 * Column B prints from. **Every money member is a decimal STRING** and is
 * already the answer: a screen shows these, never recomputes them.
 *
 * `collateralDescription` and `collateralValue` are the RESOLVED values (the
 * claim's typed override where there is one, the linked asset's otherwise).
 * A portion is absent, never null, while it cannot be derived yet — no
 * amount, or no collateral value from either source — so `=== undefined` is
 * the whole "not known yet" check.
 */
export type ClaimLien = Out<typeof V.vClaimLien>;

/** What one asset carries: its secured claims, and the sum of their amounts. */
export type AssetLiens = Out<typeof V.vAssetLiens>;

/**
 * `GET /v1/cases/{caseId}/liens`, and the `liens` member of the summary —
 * every secured claim's figures, and every asset that carries a lien. An
 * asset with no linked claim is absent rather than listed at zero.
 */
export type CaseLiens = Out<typeof V.vLiens>;

/**
 * `GET /v1/cases/{caseId}/summary` — one case from above.
 *
 * `readyToFile` is the SAME completeness gate packet assembly runs, not a
 * cheaper approximation of it, so a screen showing "ready" can never be
 * contradicted by the assembler a click later. When it is `false`, `problems`
 * is why and is never empty.
 *
 * Expensive relative to {@link Case}: the totals are computed from the case's
 * collections, so this reads all of them. Fetch it for a case overview, not to
 * learn a chapter.
 */
export type CaseSummary = Out<typeof V.vCaseSummary>;

/**
 * The IRS National Standards allowance for the case's household size
 * (B122A-2 lines 6-7), and the per-person out-of-pocket health-care rates —
 * these apply nationwide, so they are never `null` once a release exists.
 */
export type NationalStandardsFigures = Out<typeof V.vNationalStandards>;

/**
 * The IRS Local Standards for the case's county (B122A-2 lines 8-14).
 * `null` on any figure means that county is outside the launch states this
 * release covers, or the jurisdiction has not been entered yet — see
 * {@link CaseStandards.problems} for which.
 */
export type LocalStandardsFigures = Out<typeof V.vLocalStandards>;

/**
 * `GET /v1/cases/{caseId}/standards` — the published IRS allowances beside
 * Schedule J's health-care and transportation lines, for the case's own
 * jurisdiction and household (issue #348).
 *
 * NOT the means test: `state`/`county`/`householdSize` here come from
 * Debtor 1's residence address and the dependents recorded as living with
 * the debtor — the best facts on file while the workbench is being typed —
 * not the confirmed household composition the means test itself asks for.
 * The two are allowed to disagree.
 *
 * Always 200 with whichever figures resolved. `problems` explains any that
 * did not (no Debtor 1 yet, no county on file, a state the Local Standards
 * launch set does not cover) — read it before rendering a `null` figure as
 * zero.
 */
export type CaseStandards = Out<typeof V.vStandards>;

// ── The Schedule C workbench (issue #346) — mirrored from
// api/schemas/exemption_analysis.py's `ExemptionAnalysis` ───────────────

/** One answer the case may store for 106C line 1, and the scheme it means. */
export type ExemptionElectionOption = Out<typeof V.vElectionOption>;

/**
 * 106C line 1 as the server resolved it. `stored` is the case record's
 * answer; `effective` is what the analysis used — the same where the law
 * allows it, the state scheme where the state has opted out, and `null`
 * where a choice is still owed (then `entries` is empty and `problems` says
 * so). `optedOut` is `null` when the state is unknown or unsupported.
 */
export type ExemptionElection = Out<typeof V.vElection>;

/**
 * One claimable statute under the effective scheme, and what this case has
 * left under it. **Every money member is a decimal STRING.** `limit` and
 * `available` are `null` where the registry states no flat cap (an
 * unlimited homestead, a "reasonably necessary for support" entry).
 * `carryover` is the part of a wildcard's limit that is unused homestead
 * carried over. Over-claiming shows as `available: "0.00"`, never an error.
 */
export type ExemptionEntryAvailability = Out<typeof V.vEntryAvailability>;

/** A federal § 522 cap in force on the resolution date — not itself claimable. */
export type StatutoryLimitFigure = Out<typeof V.vStatutoryLimit>;

/**
 * The § 522 lookback windows as calendar dates (`YYYY-MM-DD`), computed
 * from the resolution date: (o) ten years, (p) 1,215 days, (q) five years,
 * and the § 522(b)(3)(A) 730-day domicile period.
 */
export type ExemptionLookbacks = Out<typeof V.vLookbacks>;

/** One exemption record on an asset, and what the server counts it as. */
export type AssetExemptionClaim = Out<typeof V.vAssetClaim>;

/**
 * One asset's equity and what the claims on it cover. `currentValue`,
 * `netEquity` and `unexempt` are `null` while the asset has no value typed;
 * `homesteadCap` is the § 522(p) cap where it binds this asset and
 * `capApplied` says the claims exceeded it. `suggestions` is the default
 * amount for a NEW claim under each entry id — the lesser of the unexempt
 * equity and the statute's remaining room — so the screen never subtracts.
 */
export type AssetExemptionFigures = Out<typeof V.vAssetExemptions>;

/**
 * `GET /v1/cases/{caseId}/exemption-analysis` — the Schedule C workbench's
 * read (issue #346): the registry table this case may claim under, drawn
 * down by its own claims, and every asset's value − liens − claimed.
 *
 * Always 200. `problems` lists what stopped a figure resolving (no debtor
 * state, an unsupported state, no election yet); `warnings` what to check
 * before claiming (the § 522(b)(3)(A) domicile rule, a claim citing a
 * statute outside the scheme). Nothing here is recomputed in a screen.
 */
export type ExemptionAnalysis = Out<typeof V.vExemptionAnalysis>;

/** One dated receipt behind a CMI line — the derivation's atoms. */
export type CmiEntry = Out<typeof V.vCmiEntry>;

/**
 * One B122A-1 income line of one column, as `core/cmi.py` derived it: the
 * six-month total, the monthly average the form prints, and every entry
 * behind them. `note` explains line-level arithmetic (the business/rental
 * expense subtraction, an entered override); `citation` is set on an
 * excluded line. The two extra averages appear only on business and rental
 * lines.
 */
export type CmiLine = Out<typeof V.vCmiLine>;

/** One B122A-1 column: A is Debtor 1, B is Debtor 2 or the spouse. */
export type CmiColumn = Out<typeof V.vCmiColumn>;

/** The six-month lookback the derivation read the records over. */
export type CmiWindow = Out<typeof V.vCmiWindow>;

/** A window month with no paycheck from an employment that should have one. */
export type CmiGap = Out<typeof V.vCmiGap>;

/** The § 101(10A) derivation, line by line — `core/cmi.py`'s result. */
export type CmiTrace = Out<typeof V.vCmi>;

/** B122A-1 lines 12-14: annualized CMI against the applicable median. */
export type MedianComparison = Out<typeof V.vMedianComparison>;

export type MeansTestForm = (typeof MEANS_TEST_FORMS)[number];

/**
 * One line of the calculation trace: the form it prints on (B122C-1's
 * Part 2-3 lines and B122C-2's lines share numbers, issue #365), the
 * printed line number, its subject, the computed amount, and where it came
 * from — a dataset release, an entered field, a derived input, or line
 * arithmetic.
 */
export type MeansTestLine = Out<typeof V.vMeansTestLine>;

/**
 * The Chapter 13 verdict (issue #365): B122C-1's applicable commitment
 * period under § 1325(b)(4) with the comparison that set it, whether
 * § 1325(b)(3) requires Form 122C-2 (line 17b), and — when it does —
 * B122C-2 line 45, the monthly disposable income the plan must commit.
 * `null` on a Chapter 7 trace and while the engine has not run.
 */
export type MeansTestChapter13 = Out<typeof V.vChapter13Verdict>;

/** A household size the engine read, and where it came from — both `null`
 * until the inputs can answer it. */
export type HouseholdFigure = Out<typeof V.vHouseholdSize>;

/** The three household sizes and the age bands, as the engine read them. */
export type MeansTestHousehold = Out<typeof V.vMeansTestHousehold>;

export type PresumptionExemption = (typeof PRESUMPTION_EXEMPTIONS)[number];

/** The exemptions as entered, and which one (if any) ended the test. */
export type MeansTestExemptions = Out<typeof V.vPresumptionExemptions>;

export type MeansTestOutcome = (typeof MEANS_TEST_OUTCOMES)[number];

/**
 * `GET /v1/cases/{caseId}/means-test` — the § 707(b) trace for one case as
 * of its expected filing date (issue #349), run by the SAME code path the
 * packet's B122A-1 and B122A-2 use. Nothing here is for the client to add
 * up: every figure names the rule, input or dataset release it came from.
 *
 * Always 200. `outcome` is `undetermined` with the reasons in `problems`
 * while the case is too early to answer (no household entered yet, a
 * planned filing date the datasets do not cover); `comparison` is `null`
 * then, and for an exempt debtor whose household is not entered. `lines` is
 * empty below the median and for an exempt debtor on Chapter 7 — Form
 * 122A-2 is not filed in either case. On a Chapter 13 case (issue #365)
 * the same endpoint runs § 1325(b): `chapter13` carries the verdict, and
 * `lines` holds B122C-1's Part 2-3 lines always, plus B122C-2's above the
 * median.
 */
export type CaseMeansTest = Out<typeof V.vMeansTest>;

/**
 * One reason one creditor cannot go on the matrix as recorded — issue #94.
 *
 * `creditorId` is absent on the single case-level problem (a case with no
 * creditors at all); `field` is the creditor body path the fix belongs to
 * (`name`, `address.state`, ...), so a screen can put the message next to the
 * input that needs the edit.
 */
export type CreditorMatrixProblem = Out<typeof V.vMatrixProblem>;

/**
 * `GET /v1/cases/{caseId}/creditor-matrix` — the court's mailing list, or
 * every reason there isn't one yet. `content` is the exact text of the .txt
 * file (CRLF line endings, plain ASCII) and is present only when `problems`
 * is empty: the server refuses to produce a partial matrix, because a missing
 * entry is a bankruptcy notice that never arrives. The court-format rules the
 * server enforces are cited in
 * `services/api/src/insolvia_api/core/creditor_matrix.py`.
 */
export type CreditorMatrix = Out<typeof V.vCreditorMatrix>;

// ---------------------------------------------------------------------------
// The Chapter 13 plan calculator (issue 16.2 / #366) —
// `PlanCalculation` in services/api api/schemas/plan.py is the
// shape. Money and rates are STRINGS throughout; a figure the case cannot
// answer yet is `null`, with the reason in `problems`.

export type PlanClassKey = (typeof PLAN_CLASSES)[number];

/**
 * One payee's line of the waterfall — a claim, the trustee, the attorney.
 * `allowed` is what the plan owes it before interest; `principal` and
 * `interest` what the term pays; months are 1-based and `null` when nothing
 * was paid. `source` names the claim, the plan field or the rule behind it.
 */
export type PlanPayoutRow = Out<typeof V.vPayoutRow>;

/** One class of the waterfall: its totals, its months, and its rows. */
export type PlanClass = Out<typeof V.vClassSummary>;

/** One claim's part of an unsecured pool, and why it is there. */
export type PlanPoolClaim = Out<typeof V.vPoolClaim>;

/** A figure and where it came from. */
export type SourcedAmount = Out<typeof V.vSourced>;

/** One month's scheduled payment. */
export type PlanScheduledPayment = Out<typeof V.vScheduledPayment>;

/** One lump sum the plan receives. */
export type PlanReceivedLumpSum = Out<typeof V.vPlanLumpSum>;

/** What goes into the plan, month by month. */
export type PlanFunding = Out<typeof V.vFunding>;

/**
 * Whether the payments over the term cover the waterfall. `feasible` is
 * `null` while an input the waterfall needs is missing.
 */
export type PlanFeasibility = Out<typeof V.vFeasibility>;

/** One asset's row of the liquidation analysis. */
export type LiquidationAsset = Out<typeof V.vLiquidationAsset>;

/**
 * The § 1325(a)(4) hypothetical Chapter 7: property less liens, exemptions,
 * the § 326(a) commission, other costs and priority claims — `available`
 * to general unsecured creditors, as `percentage` of the Chapter 7 pool.
 */
export type PlanLiquidation = Out<typeof V.vLiquidation>;

/** The best-interests comparison; `passes` is `null` while undetermined. */
export type PlanBestInterests = Out<typeof V.vBestInterests>;

/** The plan's general unsecured class: who is in it and what it is owed. */
export type PlanUnsecured = Out<typeof V.vUnsecured>;

/** The commitment period the means test set, and why. */
export type PlanCommitmentPeriod = Out<typeof V.vCommitmentPeriod>;

/** `GET /v1/cases/{caseId}/plan-calculation`'s body. */
export type PlanCalculation = Out<typeof V.vPlanCalculation>;

/** One unsaved alternative to calculate; `plan` is parsed like a stored one. */
export type PlanScenarioRequest = In<typeof V.vPlanScenario>;

/** One calculated alternative, in the order sent. */
export type PlanScenario = Out<typeof V.vScenarioResult>;
