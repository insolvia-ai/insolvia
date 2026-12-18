// The closed value sets of the API's string and number fields, and the
// overlay that applies them to services/api's spec at generation time.
//
// WHY AN OVERLAY. The API's pydantic models type these fields as `str`
// (`int` for a chapter), so the committed spec says only "string". The
// client has always narrowed them — its hand parsers refused a value outside
// the set — and the app relies on the narrowed types (a label per status, a
// permission per feature). `scripts/generate.ts` writes each set below into
// the spec as an `enum` before generating, so the generated validator checks
// it at runtime and the derived type is the union, with no hand parser.
//
// The way out is server-side: once a field is a `Literal[...]` in its pydantic
// model, the spec carries the enum and its entry here can go (generate.ts
// fails on an entry whose spec field already has one, so the two cannot
// drift apart silently).
//
// No imports, deliberately: generate.ts reads this file before the generated
// code it imports from exists.

/**
 * A case's position in its lifecycle (issue 14.3 / #355) — mirrors
 * `insolvia_core.cases.STATUSES`, member for member and in lifecycle order:
 * `intake` and `ready_to_file`, retained and being prepared; `filed`; its two
 * outcomes `discharged` and `dismissed`; and `closed`. Exported as a VALUE
 * because the app renders it as a picker. There is no prospect CASE: the
 * funnel before retention is the client's ({@link FirmClient.prospect_stage}).
 *
 * Which moves the server accepts is {@link CASE_TRANSITIONS}; a move off it
 * answers 409.
 */
export const CASE_STATUSES = [
  'intake',
  'ready_to_file',
  'filed',
  'discharged',
  'dismissed',
  'closed',
] as const;

/**
 * 106C line 1 — which § 522(b) set the debtor claims (issue #346). Mirrors
 * `insolvia_core.cases.EXEMPTION_SETS`, member for member, and is exported
 * as a VALUE because the app renders it as a picker. `federal` is
 * § 522(b)(2), the § 522(d) list; `state_and_federal_nonbankruptcy` is
 * § 522(b)(3), the domicile state's scheme plus the federal non-bankruptcy
 * exemptions. Whether `federal` may be stored at all is the state's opt-out
 * rule — the API refuses it for an opted-out state with a 400 keyed
 * `exemption_set`, and {@link ExemptionAnalysis.election} says which options
 * the case actually has.
 */
export const EXEMPTION_SETS = ['state_and_federal_nonbankruptcy', 'federal'] as const;

/**
 * The questionnaire's sections (ADR 0023 PR 3), in the order a client works
 * through them. Stable ids: the questionnaire's questions (#363) hang off
 * them. `personal_information` is always on; the other five a firm may
 * switch off for its clients.
 */
export const QUESTIONNAIRE_SECTION_IDS = [
  'personal_information',
  'property',
  'debts',
  'income',
  'expenses',
  'other',
] as const;

/**
 * Whether a document's bytes are known to be in the bucket.
 *
 * - `'pending'` — an upload was authorised and a capability minted. Nothing
 *   knows whether the bytes landed, and `byteSize` is still the client's own
 *   claim.
 * - `'stored'` — the server saw the object. `byteSize` is what S3 counted.
 *
 * **This is the field a client branches on.** A `'pending'` row is not noise
 * to be filtered out — it is the case's record of an upload that did not
 * finish, and the UI showing it as "upload didn't finish, retry" is the whole
 * reason the API lists it.
 *
 * Derived from a runtime array for the same reason {@link DOCUMENT_KINDS} is.
 */
export const DOCUMENT_STATUSES = ['pending', 'stored'] as const;

/** {@link Document.channel}'s two values — `documents.CHANNELS` server-side. */
export const DOCUMENT_CHANNELS = ['staff', 'client'] as const;

/** A request's three statuses. `received` is never set by hand. */
export const DOCUMENT_REQUEST_STATUSES = ['requested', 'received', 'waived'] as const;

/** B101 line 6. `other` carries the explanation the form asks for. */
export const VENUE_BASES = ['lived_longest_180_days', 'other'] as const;

/**
 * The four checkboxes of B101 line 15, named rather than numbered so a form
 * revision that reorders them does not silently change stored meanings.
 */
export const COUNSELING_STATUSES = [
  'completed_with_certificate',
  'completed_certificate_pending',
  'exigent_circumstances_waiver_requested',
  'not_required',
] as const;

/** The form's three grounds. Only meaningful with status `not_required`. */
export const COUNSELING_EXEMPTIONS = ['incapacity', 'disability', 'active_duty'] as const;

/**
 * Who supplied a value.
 *
 * `imported` sits with `ai_extracted` rather than with `staff_typed`: machine-
 * supplied is machine-supplied, and the source system does not change who is
 * signing the form. Both are subject to the confirm-before-entry rule below.
 *
 * `library` (issue 13.9 / #350) is a value COPIED from the firm's reusable
 * creditor library onto a case record — a human chose the entry, so it needs
 * no confirmation, the same as `staff_typed`. See {@link libraryProvenance}
 * and {@link ProvenanceEntry.library_creditor_id}.
 *
 * `client` (ADR 0022) is a debtor's identity COPIED from the firm's client
 * directory when the case was opened for that client, or when the client was
 * linked to the role — a human's choice, like `library`, so no confirmation.
 * See {@link ProvenanceEntry.client_id}.
 *
 * `client_answered` (ADR 0023 PR 4) is a value the DEBTOR gave through the
 * client portal, which a person at the firm accepted through the review
 * queue — confirmed, like `ai_extracted`, and named apart from `client`
 * because "the firm copied this" and "the debtor told us" are different
 * facts on a petition. Only the review queue mints it; a save may echo it
 * back on an untouched value ({@link revisedProvenance} does) and never
 * claim it.
 */
export const PROVENANCE_SOURCES = [
  'staff_typed',
  'ai_extracted',
  'imported',
  'library',
  'client',
  'client_answered',
] as const;

/**
 * One record per role per case. `FILING_ROLES` mirrors `core/debtors.py`, and
 * the ORDER is meaningful: it is the order the forms print debtors in.
 *
 * `non_filing_spouse` is a role rather than a flag because form 106I's second
 * column may belong to a spouse who is not filing at all.
 */
export const FILING_ROLES = ['debtor_1', 'debtor_2', 'non_filing_spouse'] as const;

/**
 * The two kinds of tax identifier a debtor may have (issue 13.12 / #382),
 * mirroring `insolvia_core.tax_ids.TAX_ID_KINDS`. The API decides which one a
 * number can be by its shape — an ITIN begins with 9 and an SSN never does —
 * and refuses a value that claims the wrong kind, so the picker here is the
 * person's statement, not a hint.
 */
export const TAX_ID_KINDS = ['ssn', 'itin'] as const;

/** B122A-1's two columns: A is Debtor 1, B is Debtor 2 or the spouse. */
export const INCOME_COLUMNS = ['A', 'B'] as const;

/** The forms a trace line can print on. */
export const MEANS_TEST_FORMS = ['122A-2', '122C-1', '122C-2'] as const;

/**
 * B122A-1 line 1's four answers (issue #349), named for their meaning.
 * Mirrors `insolvia_core.means_test_inputs.MARITAL_FILING_STATUSES`. Entered
 * only to override what the debtor records already say — the "living
 * separately" declaration, under which Column B is not filled in, is the
 * one the records cannot express.
 */
export const MARITAL_FILING_STATUSES = [
  'not_married',
  'married_filing_jointly',
  'married_not_filing_same_household',
  'married_not_filing_separated',
] as const;

/** The three Form 122A-1Supp exemption flags. */
export const PRESUMPTION_EXEMPTIONS = [
  'non_consumer_debts',
  'disabled_veteran',
  'reservist_national_guard',
] as const;

/**
 * How the test ended. `undetermined` means the engine refused and
 * {@link CaseMeansTest.problems} says why; `exempt` means a Form 122A-1Supp
 * exemption ended it before the median. On a Chapter 13 case the outcomes
 * are `below_median` (line 17a: no Form 122C-2) and `above_median` (line
 * 17b: disposable income is determined under § 1325(b)(3)) — there is no
 * presumption of abuse to find.
 */
export const MEANS_TEST_OUTCOMES = [
  'below_median',
  'above_median',
  'no_presumption',
  'presumption_of_abuse',
  'exempt',
  'undetermined',
] as const;

/** The waterfall's classes, in distribution order. */
export const PLAN_CLASSES = [
  'trustee',
  'ongoing_payments',
  'secured',
  'attorney_fees',
  'priority',
  'general_unsecured',
] as const;

/**
 * What one answer box holds — `insolvia_core.questions.INPUT_TYPES`.
 * `money` is a decimal string (`"1200.00"`), never a number; `whole_number`
 * is a JSON integer; `date` is `YYYY-MM-DD`; `address` is a
 * {@link PortalAnswerAddress}.
 */
export const PORTAL_INPUT_TYPES = [
  'text',
  'long_text',
  'date',
  'money',
  'whole_number',
  'address',
] as const;

/**
 * Where a prospect CLIENT sits in the funnel (issue #355) — mirrors
 * `insolvia_core.firm_clients.PROSPECT_STAGES`. A client is a prospect while
 * {@link FirmClient.first_retained_at} is absent; opening their first case
 * retains them and clears the stage.
 */
/** `active` is the only stored status: revoking DELETES the credential. */
export const FILING_CREDENTIAL_STATUSES = ['active'] as const;

/** Whether a claim's unsecured portion was derived or typed by a preparer. */
export const UNSECURED_SOURCES = ['manual', 'derived'] as const;

export const PROSPECT_STAGES = [
  'possible',
  'consultation_scheduled',
  'awaiting_signed_agreement',
  'exhausted',
] as const;

/** The features a firm member holds a `PermissionLevel` on. */
export const FIRM_FEATURES = [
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

/** Permission levels, weakest first. */
export const PERMISSION_LEVELS = ['hidden', 'view_only', 'add_edit'] as const;

/** A firm member's role. */
export const FIRM_ROLES = ['attorney', 'paralegal', 'staff'] as const;

/** A firm member's account status. */
export const FIRM_USER_STATUSES = ['active', 'disabled'] as const;

/** A firm's status. */
export const FIRM_STATUSES = ['active', 'suspended'] as const;

/** A firm client's status. */
export const FIRM_CLIENT_STATUSES = ['active', 'archived'] as const;

/** Which debtor a portal client is. */
export const CLIENT_ROLES = ['debtor_1', 'debtor_2'] as const;

/** A portal client's invitation status. */
export const PORTAL_CLIENT_STATUSES = ['invited', 'active', 'revoked'] as const;

/** The bankruptcy chapters a case can be under. */
export const CASE_CHAPTERS = [7, 11, 12, 13] as const;

/** The async pipeline's job kinds. */
export const JOB_KINDS = [
  'echo',
  'packet_assembly',
  'petition_review',
  'document_extraction',
] as const;

/** A job's lifecycle states. */
export const JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed'] as const;

/** An extraction candidate's review states. */
export const CANDIDATE_STATUSES = [
  'pending',
  'accepted',
  'corrected',
  'rejected',
  'withdrawn',
] as const;

/** The kinds of event in a case's lifecycle history (ADR 0027,
 * `insolvia_core.cases.LIFECYCLE_KINDS`). Only `status` is written today. */
export const LIFECYCLE_EVENT_KINDS = [
  'status',
  'conversion',
  'confirmation',
  'confirmation_denied',
] as const;

/** Where a lifecycle event came from (`insolvia_core.cases.PROVENANCES`). */
export const LIFECYCLE_PROVENANCES = ['manual', 'filing-worker', 'court_notice'] as const;

/** `Schema.field` in the spec → the values that field may take. An array
 * field takes the set for its items; a nullable one keeps its `null`. */
export const SPEC_ENUMS: Readonly<Record<string, readonly (string | number)[]>> = {
  'Answer.filingRole': CLIENT_ROLES,
  'Answer.sectionId': QUESTIONNAIRE_SECTION_IDS,
  'Answer.status': CANDIDATE_STATUSES,
  'AnswerInput.type': PORTAL_INPUT_TYPES,
  'Candidate.status': CANDIDATE_STATUSES,
  'Case.chapter': CASE_CHAPTERS,
  'Case.exemptionSet': EXEMPTION_SETS,
  'Case.status': CASE_STATUSES,
  'CasePublicStatus.chapter': CASE_CHAPTERS,
  'CasePublicStatus.stage': CASE_STATUSES,
  'ClassSummary.key': PLAN_CLASSES,
  'ClientCase.filing_role': FILING_ROLES,
  'CmiColumn.column': INCOME_COLUMNS,
  'Colleague.role': FIRM_ROLES,
  'CreditCounseling.exemption_reason': COUNSELING_EXEMPTIONS,
  'CreditCounseling.status': COUNSELING_STATUSES,
  'Debtor.filing_role': FILING_ROLES,
  'Document.channel': DOCUMENT_CHANNELS,
  'Document.status': DOCUMENT_STATUSES,
  'DocumentRequest.status': DOCUMENT_REQUEST_STATUSES,
  'Election.effective': EXEMPTION_SETS,
  'Election.stored': EXEMPTION_SETS,
  'ElectionOption.value': EXEMPTION_SETS,
  'Firm.defaultChapter': CASE_CHAPTERS,
  'Firm.status': FIRM_STATUSES,
  'FirmClient.prospect_stage': PROSPECT_STAGES,
  'FirmClient.status': FIRM_CLIENT_STATUSES,
  'FirmUser.role': FIRM_ROLES,
  'FirmUser.status': FIRM_USER_STATUSES,
  'Job.kind': JOB_KINDS,
  'Job.status': JOB_STATUSES,
  'MaritalFilingStatus.value': MARITAL_FILING_STATUSES,
  'MeansTest.outcome': MEANS_TEST_OUTCOMES,
  'ClaimLien.unsecuredSource': UNSECURED_SOURCES,
  'FilingCredential.status': FILING_CREDENTIAL_STATUSES,
  'MeansTestLine.form': MEANS_TEST_FORMS,
  'MeFirm.defaultChapter': CASE_CHAPTERS,
  'MeFirm.role': FIRM_ROLES,
  'PortalAccess.status': PORTAL_CLIENT_STATUSES,
  'PortalCase.roles': CLIENT_ROLES,
  'PortalClient.filingRole': CLIENT_ROLES,
  'PortalDocument.status': DOCUMENT_STATUSES,
  'PortalDocumentRequest.status': DOCUMENT_REQUEST_STATUSES,
  'PortalSection.id': QUESTIONNAIRE_SECTION_IDS,
  'PresumptionExemptions.applied': PRESUMPTION_EXEMPTIONS,
  'LifecycleEvent.chapter': CASE_CHAPTERS,
  'LifecycleEvent.fromChapter': CASE_CHAPTERS,
  'LifecycleEvent.fromStatus': CASE_STATUSES,
  'LifecycleEvent.kind': LIFECYCLE_EVENT_KINDS,
  'LifecycleEvent.provenance': LIFECYCLE_PROVENANCES,
  'LifecycleEvent.toChapter': CASE_CHAPTERS,
  'LifecycleEvent.toStatus': CASE_STATUSES,
  'ProvenanceEntry.source': PROVENANCE_SOURCES,
  'QuestionnaireSection.id': QUESTIONNAIRE_SECTION_IDS,
  'ReviewQuestion.filingRole': CLIENT_ROLES,
  'ReviewQuestion.sectionId': QUESTIONNAIRE_SECTION_IDS,
  'TaxIdView.kind': TAX_ID_KINDS,
  'Venue.basis': VENUE_BASES,
};

/** `Schema.field` maps keyed by a closed set: every key present in the
 * output, a missing one filled with `missing`. A permission the server did
 * not send is `hidden` — a client that read it as permissive would show a
 * button the server refuses. */
export const SPEC_ENUM_MAPS: Readonly<
  Record<string, { keys: readonly string[]; values: readonly string[]; missing: string }>
> = {
  'FirmUser.permissions': { keys: FIRM_FEATURES, values: PERMISSION_LEVELS, missing: 'hidden' },
  'MeFirm.permissions': { keys: FIRM_FEATURES, values: PERMISSION_LEVELS, missing: 'hidden' },
};
