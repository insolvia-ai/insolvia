# insolvia_core

The shared domain of Insolvia's Python services: firms and tenancy, Cognito
access-token verification, the case domain (cases, debtors, documents, the
generic case collections, provenance), and the AWS + in-memory adapters behind
all of it. The firm domain was extracted from `services/api`
([#208](https://github.com/insolvia-ai/insolvia/issues/208)) so the tenant API
and the admin service compose one firm domain instead of two drifting copies;
the case domain followed when the MCP service became its second importer
([ADR 0016](../../docs/adr/0016-mcp-server-is-its-own-service.md),
[#262](https://github.com/insolvia-ai/insolvia/issues/262)) — the stored
item shapes live here in exactly one place.

Not published anywhere. Each consumer installs it by relative path from its
`requirements.txt` (`../../packages/insolvia_core`), and the service Docker
builds use the repo root as context so the same line resolves there.

## Layout

```
src/insolvia_core/
├── firms.py           the firm domain: entities, parsing, permissions, item shapes
├── auth.py            JWT verification for Cognito access tokens (issuer passed in)
├── errors.py          the error vocabulary consumers map to HTTP statuses
├── cases.py           the case root: parsing, item shape, cursors, access scoping
├── access.py          Accessor + may_see_case — the one owner of who sees which case
├── access_log.py      the who-read-which-case audit event and item shape
├── case_entities.py   the generic case-collection record (issue #249)
├── case_collections.py  the entity-kind registry the generic routes/tools serve
├── debtors.py · documents.py · petitions.py · creditors.py · claims.py ·
│   assets.py · exemption_claims.py · codebtors.py · contract_leases.py ·
│   income.py · expenses.py · sofa.py    per-entity parse functions and bodies
├── fields.py          the shared field parsers those entities are built from
├── provenance.py      per-field provenance: parsing and the confirm-before-entry invariants
├── tax_ids.py         the debtor's SSN/ITIN: shape rules, the sealed item, the logged full-value read
├── filing_credentials.py  the CM/ECF credential vault (ADR 0024): enrol, status, revoke, the logged open, withdrawal
├── filing_authorization.py  the attorney's written authorization (ADR 0024 guardrail 2): the versioned text, sign, "current"
├── agreements/        versioned legal-ish texts shipped in the wheel (filing-authorization/<version>.txt) — append-only
├── ports.py           FirmStore · UserDirectory · JwksProvider · CaseStore ·
│                      DocumentStore · DocumentBlobStore · DebtorStore ·
│                      CaseEntityStore · AccessLog · TaxIdStore · TaxIdCipher ·
│                      FilingCredentialStore · FilingCredentialSealer · FilingCredentialOpener ·
│                      FilingAuthorizationStore
└── adapters/
    ├── envelope.py  the AES-GCM half of the tax-id envelope both ciphers share
    ├── aws/     Cognito directory · JWKS fetcher · S3 blobs · the KMS tax-id cipher
    └── memory/  in-memory stand-ins for tests and local dev servers (a fixed-key tax-id cipher)
```

## Developing

The API's venv installs this package with everything pinned — set up via
`./services/api/scripts/dev-setup.sh`, then from this directory:

```bash
../../services/api/.venv/bin/pytest
```

Locally each consumer's venv installs it editable (`scripts/dev-python-venv.sh`,
run by every setup and test script), so a change here is live in every
consumer's tests at once. CI and the Docker images install it by path.

CI gate: the `Core package` job in `.github/workflows/core-pr.yml` (ruff,
mypy `--strict`, pytest), plus every consumer's own suite — `api-pr.yml`
re-runs on any change here, because the package ships inside that image.
