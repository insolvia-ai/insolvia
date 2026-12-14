from __future__ import annotations

from insolvia_core.adapters.aws.jwks_provider import CognitoJwksProvider
from insolvia_core.adapters.postgres.access_log import PostgresAccessLog
from insolvia_core.adapters.postgres.candidate_store import PostgresCandidateStore
from insolvia_core.adapters.postgres.case_entity_store import PostgresCaseEntityStore
from insolvia_core.adapters.postgres.case_store import PostgresCaseStore
from insolvia_core.adapters.postgres.debtor_store import PostgresDebtorStore
from insolvia_core.adapters.postgres.document_store import PostgresDocumentStore
from insolvia_core.adapters.postgres.firm_store import PostgresFirmStore
from insolvia_core.ports import JwksProvider

from insolvia_mcp.api.dependencies import McpDependencies
from insolvia_mcp.api.server import create_asgi_app
from insolvia_mcp.core.config import load_config
from insolvia_mcp.core.logging import configure_logging

config = load_config()
if config.environment != "local":
    raise RuntimeError("the development server requires INSOLVIA_ENV=local")

configure_logging()

# Adapter composition: every store is this machine's Docker Postgres (ADR
# 0030), the one the API's compose stack runs (services/api/scripts/dev-up.sh)
# and scripts/dev-aws-seed.sh loads. load_config() refused to start without
# DATABASE_URL, so there is no in-memory fallback to drift into.
assert config.database_url is not None
case_store = PostgresCaseStore(config.database_url)
case_entity_store = PostgresCaseEntityStore(config.database_url)
debtor_store = PostgresDebtorStore(config.database_url)
document_store = PostgresDocumentStore(config.database_url)
candidate_store = PostgresCandidateStore(config.database_url)
access_log = PostgresAccessLog(config.database_url)
firm_store = PostgresFirmStore(config.database_url)

# Auth against the shared dev Cognito pool when AUTH_ISSUER_URL and
# AUTH_CLIENT_IDS are set. Unset, the provider is simply absent and every
# call answers 401 — the bare dev server still serves the protected-resource
# metadata, and auth fails CLOSED rather than waving requests through. This
# is the ONE entrypoint that tolerates missing auth config; mcp_lambda.py
# refuses to boot without it.
jwks_provider: JwksProvider | None = None
if config.auth_issuer_url and config.auth_client_ids:
    jwks_provider = CognitoJwksProvider(config.auth_issuer_url)

app = create_asgi_app(
    McpDependencies(
        config=config,
        case_store=case_store,
        case_entity_store=case_entity_store,
        debtor_store=debtor_store,
        document_store=document_store,
        candidate_store=candidate_store,
        access_log=access_log,
        firm_store=firm_store,
        jwks_provider=jwks_provider,
    )
)
