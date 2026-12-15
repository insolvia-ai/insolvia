from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass

from insolvia_core.database import database_url
from insolvia_core.errors import ValidationError

SERVICE_NAME = "insolvia-api"

ENVIRONMENTS = ("local", "staging", "production")

# Per-environment CORS allowlist (issue #68). Exact origins only — NO
# wildcard, ever:
#   - The desktop app is a native client and sends no Origin header at all.
#     "No Origin" must never become a reason to widen this list or answer
#     with `*` — CORS simply does not apply to that client, and the browser
#     clients CORS does protect get the tightest possible policy.
#   - www.insolvia.ai deliberately does NOT appear here: the marketing site's
#     waitlist action calls POST /v1/waitlist server-to-server from its SSR
#     Lambda (no browser, no Origin header), so CORS is not in play for it
#     (docs/adr/0001).
# Localhost dev origins are handled separately (cors_allow_localhost) because a
# browser dev server may bind any port; the response still echoes the one
# matched origin, never a wildcard.
_CORS_ALLOWED_ORIGINS: dict[str, tuple[str, ...]] = {
    "production": ("https://app.insolvia.ai",),
    "staging": ("https://staging-app.insolvia.ai",),
    "local": (),
}

# Where the marketing site lives, per environment (issue #80). Every URL this
# service puts in an outgoing email — the privacy policy, the unsubscribe link
# — is built from this, so a staging email links staging pages and a
# production email links production pages. That matters more than it sounds:
# staging mail pointing at www.insolvia.ai/unsubscribe would send a tester's
# click to the production API, and it would work, and it would suppress the
# address in production.
#
# A constant map rather than an SSM parameter because these hosts are decided
# in this repo (infra/envs/*/variables.tf marketing_subdomain) and change with
# a code review, not with an ops action. `local` is the React Router dev
# server's default port.
_MARKETING_ORIGINS: dict[str, str] = {
    "production": "https://www.insolvia.ai",
    "staging": "https://staging-www.insolvia.ai",
    "local": "http://localhost:3000",
}

# Where the APP lives, per environment — the origin the client-portal
# invitation mail (ADR 0023) sends a debtor to, as `<origin>/portal`. A
# constant map for `_MARKETING_ORIGINS`' reason: the hosts are decided in this
# repo (infra/envs/*/variables.tf `subdomain`) and change with a review. The
# same origins the portal app client registers its callbacks on
# (infra/modules/auth, `web_origins`); `local` is `npx expo start --web
# --port 3000`, which the dev pool registers.
_APP_ORIGINS: dict[str, str] = {
    "production": "https://app.insolvia.ai",
    "staging": "https://staging-app.insolvia.ai",
    "local": "http://localhost:3000",
}


@dataclass(frozen=True)
class AppConfig:
    """The service configuration, parsed and validated once at composition time.

    load_config is the only real constructor — the field defaults exist so
    tests can build a local config tersely, and they match INSOLVIA_ENV=local.
    Everything is read in load_config; nothing else in the package touches
    os.environ.
    """

    environment: str
    # Postgres (ADR 0030). load_config refuses to start a service without it.
    database_url: str | None = None
    case_table_name: str | None = None
    auth_user_pool_id: str | None = None
    case_document_bucket: str | None = None
    # A local S3-compatible server (#624): where this process reaches it, and
    # where a browser does. Unset everywhere deployed.
    case_document_endpoint_url: str | None = None
    case_document_public_endpoint_url: str | None = None
    job_queue_url: str | None = None
    filing_queue_url: str | None = None
    anthropic_api_key: str | None = None
    mailer_api_url: str | None = None
    unsubscribe_secret: str | None = None
    auth_issuer_url: str | None = None
    auth_client_id: str | None = None
    auth_portal_client_id: str | None = None
    marketing_origin: str = _MARKETING_ORIGINS["local"]
    app_origin: str = _APP_ORIGINS["local"]
    cors_allowed_origins: tuple[str, ...] = ()
    cors_allow_localhost: bool = True
    # FastAPI's /docs and /openapi.json (ADR 0031).
    api_docs: bool = True


def load_config(environ: Mapping[str, str] | None = None) -> AppConfig:
    """Build the configuration from the environment.

    INSOLVIA_ENV (local|staging|production) defaults to "local", mirroring the
    app's EXPO_PUBLIC_INSOLVIA_ENV. DATABASE_URL is the Postgres database
    (ADR 0030) holding the firm stores, the portal bindings and the waitlist;
    a running service refuses to start without it.
    CASE_TABLE_NAME is `insolvia-<env>-cases`, a historical name: since
    ADR 0030 no table carries it. It names the case key, whose alias the
    tax-id and credential ciphers derive from it (`case_key_alias`). Unset
    means the development key stand-in, which unit tests and the bare
    development server use.
    The append-only access log (who read or changed which case) is the
    `case_access_log` table in DATABASE_URL, which this service's role may
    INSERT into and nothing else (migration 0003).
    AUTH_USER_POOL_ID names the Cognito pool this environment authenticates
    against. It is NOT redundant with AUTH_ISSUER_URL, which ends in the same
    id: parsing an id out of a URL to make an AWS API call would make the
    format of that URL load-bearing in a way Cognito never promised. One value
    is verified against, one is called — they happen to agree, and neither is
    derived from the other. Only POST /v1/firm/users needs it; unset means the
    in-memory directory, same shape as the stores above.
    CASE_DOCUMENT_BUCKET names the S3 bucket holding a case's source documents
    — credit reports, pay stubs, bank statements (issue 8.6). Same SSM
    derivation and the same unset-means-in-memory shape as the three above; in
    local dev it is likewise this machine's real per-developer bucket
    (scripts/dev-aws-setup.sh writes it into services/api/.env) rather than an
    emulator. The bucket's KMS key is deliberately NOT configuration: it is the
    case key, S3 resolves it from the bucket's default encryption, and nothing
    in this service ever names it — which is what keeps this service's only
    KMS reach fenced to `kms:ViaService = s3` (modules/case_documents).
    CASE_DOCUMENT_ENDPOINT_URL / CASE_DOCUMENT_PUBLIC_ENDPOINT_URL point the
    bucket at a local S3-compatible server instead (#624: services/api's
    compose stack runs one) — the first is where this process reaches it, the
    second the address presigned URLs are signed for, the browser's.
    JOB_QUEUE_URL is the SQS queue the accept endpoint hands pipeline jobs to
    (ADR 0018; published to SSM as /insolvia/<env>/api/job-queue-url and
    re-derived into this env var by the deploy workflow). In local dev it is
    this machine's real per-developer queue (scripts/dev-aws-setup.sh writes
    it into services/api/.env), consumed by entrypoints/worker_poller.py —
    the same no-emulator rule as every store above. Unset does NOT fall back
    to a working in-memory pipeline: the composed MemoryJobQueue only records
    the enqueue, and POST /v1/cases/<id>/jobs answers 503 when no queue is
    composed at all — accepting work that can never run would be a lie the
    status read repeats forever.
    FILING_QUEUE_URL is the filing worker's own SQS queue (ADR 0024 PR 6;
    infra/modules/filing_queue, published as /insolvia/<env>/api/filing-
    queue-url and derived the same way). The attorney's approval is its one
    producer. Locally it is this machine's real dev queue; unset, the Lambda
    composes no filing queue and approving answers 503 (an approval nothing
    could ever act on is not recorded), and the plain dev server composes the
    in-memory queue, which records the job and sends nothing.
    ANTHROPIC_API_KEY is the Anthropic API key the AI petition-review worker
    calls Claude with (issue #97, ADR 0019 — extraction 8.7 will share it).
    The SDK's own variable name, so a maintainer's exported key and the
    deployed value spell identically. Deployed environments read it from the
    GitHub environment secret ANTHROPIC_API_KEY — a secret a HUMAN creates
    (the value cannot be generated; see ADR 0019's rollout note, amended
    2026-09-05) — which the deploy workflow overlays onto the SSM-derived
    environment of both Lambdas. Unset is NOT a degraded mode that skips
    the model: the worker
    entrypoints compose no ReviewModel without it, and a `petition_review`
    job then fails deterministically with category `not_configured` — honest
    now, and it starts working on the first deploy after the key exists.
    Only the worker composes it; the API Lambda carries the variable (one
    namespace, one derivation) but no code path reads it there.
    MAILER_API_URL is the mailer service's public HTTPS base URL (published
    to SSM as /insolvia/<env>/api/mailer-api-url and re-derived into this env
    var by the deploy workflow); unset means the in-memory mailer, same
    fallback shape as the waitlist store.
    UNSUBSCRIBE_SECRET is the HMAC key for unsubscribe tokens (SSM
    SecureString /insolvia/<env>/api/unsubscribe-secret, same derivation).
    Unset is NOT a fallback: core/unsubscribe.py refuses to mint or verify
    without it rather than degrading to unsigned tokens, so the failure is a
    500 on the unsubscribe route and a send that carries no unsubscribe link
    — loud, not silent.
    AUTH_ISSUER_URL and AUTH_CLIENT_ID are the Cognito pool's OIDC issuer
    (https://cognito-idp.<region>.amazonaws.com/<pool-id>) and the web app
    client id every access token must name (issue #79 / 7.4). Same SSM
    derivation as the two above: /insolvia/<env>/api/auth-issuer-url and
    .../auth-client-id. Unset follows UNSUBSCRIBE_SECRET's rule, NOT
    MAILER_API_URL's — there is no degraded mode where a protected route
    stops checking. `core/auth.py`'s settings_or_raise turns either one
    missing into a 401 on every protected route, and api_lambda.py refuses to
    boot without both.
    AUTH_PORTAL_CLIENT_ID is the client portal's app client (ADR 0023) — the
    ONE client id every /v1/portal/ route verifies, and disjoint from
    AUTH_CLIENT_ID by construction (/insolvia/<env>/api/auth-portal-client-id,
    same derivation). Unset fails CLOSED the same way: every portal route
    answers 401, and staff routes are untouched — see
    insolvia_core.auth.portal_settings_or_raise, which also refuses to verify
    anything if the two ids are ever equal.
    API_DOCS (on|off) serves FastAPI's /docs page and /openapi.json (ADR
    0031): Terraform writes `on` for staging and `off` for prod
    (/insolvia/<env>/api/api-docs). Unset is on everywhere but production,
    so a prod namespace that lost the key stays closed.
    """
    source = os.environ if environ is None else environ
    environment = source.get("INSOLVIA_ENV", "local")
    if environment not in ENVIRONMENTS:
        raise ValidationError(
            f"INSOLVIA_ENV must be one of {', '.join(ENVIRONMENTS)}, "
            f"got {environment!r}"
        )
    return AppConfig(
        environment=environment,
        database_url=database_url(source, required=environ is None),
        case_table_name=source.get("CASE_TABLE_NAME") or None,
        auth_user_pool_id=source.get("AUTH_USER_POOL_ID") or None,
        case_document_bucket=source.get("CASE_DOCUMENT_BUCKET") or None,
        case_document_endpoint_url=source.get("CASE_DOCUMENT_ENDPOINT_URL") or None,
        case_document_public_endpoint_url=(
            source.get("CASE_DOCUMENT_PUBLIC_ENDPOINT_URL") or None
        ),
        job_queue_url=source.get("JOB_QUEUE_URL") or None,
        filing_queue_url=source.get("FILING_QUEUE_URL") or None,
        anthropic_api_key=source.get("ANTHROPIC_API_KEY") or None,
        mailer_api_url=source.get("MAILER_API_URL") or None,
        unsubscribe_secret=source.get("UNSUBSCRIBE_SECRET") or None,
        auth_issuer_url=source.get("AUTH_ISSUER_URL") or None,
        auth_client_id=source.get("AUTH_CLIENT_ID") or None,
        auth_portal_client_id=source.get("AUTH_PORTAL_CLIENT_ID") or None,
        marketing_origin=_MARKETING_ORIGINS[environment],
        app_origin=_APP_ORIGINS[environment],
        cors_allowed_origins=_CORS_ALLOWED_ORIGINS[environment],
        cors_allow_localhost=environment != "production",
        api_docs=_api_docs(source.get("API_DOCS"), environment),
    )


def _api_docs(value: str | None, environment: str) -> bool:
    if not value:
        return environment != "production"
    if value not in ("on", "off"):
        raise ValidationError(f"API_DOCS must be on or off, got {value!r}")
    return value == "on"
