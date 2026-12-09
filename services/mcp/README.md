# services/mcp

Insolvia's remote MCP server ([ADR 0016](../../docs/adr/0016-mcp-server-is-its-own-service.md)):
the tool surface [`docs/reference/mcp-surface.md`](../../docs/reference/mcp-surface.md)
specifies, exposed to an attorney's AI harness over Streamable HTTP. Eight
tools over the shared case domain (`packages/insolvia_core`): read cases and
their records, propose candidate records for human review, and poll the
review outcome. An agent never writes case data
([ADR 0013](../../docs/adr/0013-mcp-server-replaces-direct-pms-integration.md)).

Built on the official [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk)
(spec revision 2026-07-28, stateless Streamable HTTP) behind Mangum on
Lambda, exactly one instance per environment:

| Environment | Endpoint |
|---|---|
| local | `http://127.0.0.1:8788/mcp` (`scripts/dev-up.sh`) |
| staging | `https://staging-mcp.insolvia.ai/mcp` |
| prod | `https://mcp.insolvia.ai/mcp` |

Auth is OAuth against the environment's existing Cognito pool
([#261](https://github.com/insolvia-ai/insolvia/issues/261)): the server is
an OAuth 2.1 resource server publishing RFC 9728 protected-resource metadata,
and every session resolves to a Cognito `sub` with firm permissions looked up
per call ([ADR 0009](../../docs/adr/0009-a-case-belongs-to-a-firm.md)).
Because Cognito has no dynamic client registration, each harness gets a
**pre-registered app client** (Terraform, insolvia-services'
`infra/modules/auth`, ADR 0026): `claude` on
every environment, `inspector` on dev and staging only. The set of those
client ids IS the server's token allowlist (`AUTH_CLIENT_IDS`), disjoint
from the app's client — an app token presented here fails closed, which is
the audience check Cognito's `aud`-less access tokens cannot carry. Token
posture matches the SPA (1 h access, 30-day rotating refresh): revocation
does not ride on token lifetime, because permissions are re-read from the
store on every call.

## Layout

```
src/insolvia_mcp/
├── core/          config · tools (the eight tools' logic and gates); the
│                  candidate domain is insolvia_core.candidates
├── api/           the MCP SDK wiring: server + tool registration, token
│                  verification, the result/error envelope
├── adapters/      empty shells; every store comes from insolvia_core.adapters
└── entrypoints/   mcp_lambda (Mangum) · development_server (uvicorn)
```

## Developing

```bash
./services/mcp/scripts/dev-setup.sh   # venv (no AWS)
./services/mcp/scripts/dev-up.sh      # serve http://127.0.0.1:8788/mcp
./services/mcp/scripts/dev-test.sh    # ruff + mypy + pytest, same as CI
```

`dev-up.sh` runs against the Postgres the API's compose stack starts
(`./scripts/dev-up.sh` or `./services/api/scripts/dev-up.sh`) and reads
`services/mcp/.env`, which `./scripts/dev-aws-seed.sh` writes beside the
API's: the dev pool's issuer URL, the MCP harness client ids and
`DATABASE_URL`. That script needs one AWS login, to read the pool's public
ids; nothing else here touches AWS. Without the file the server starts with
auth failing closed (every call 401s).

### Connecting an MCP inspector locally

1. `./services/mcp/scripts/dev-up.sh` in one terminal.
2. `npx @modelcontextprotocol/inspector` in another; choose transport
   **Streamable HTTP** and URL `http://127.0.0.1:8788/mcp`.
3. Hit connect: the inspector gets a 401 pointing at
   `/.well-known/oauth-protected-resource/mcp`, discovers the dev pool, and
   opens its hosted sign-in. Use the seeded dev account
   (`scripts/dev-aws-seed.sh`; password context in
   `~/.config/insolvia/dev.env`).
4. List tools, call `whoami`, then `list_cases` → `propose_case_records` →
   `check_proposals` against your own dev data.
5. Clients ([ADR 0022](../../docs/adr/0022-a-client-is-not-a-case.md)):
   `whoami` reports `permissions.clients` — `hidden` until an admin grants
   it. With the grant, `list_case_records` with `entityType: "clients"` on a
   seeded case answers the client each debtor is linked to, and
   `get_case_record` with one of those ids answers that record. Check both
   show `tax_id_last_four` and nothing else of the tax id, and that without
   the grant both refuse `permission_denied`.

If a client cannot run the browser flow, mint a token directly against the
dev pool's MCP app client (`aws cognito-idp initiate-auth` with
`USER_PASSWORD_AUTH`) and paste it as a bearer token — the server only ever
sees the token either way.

## Testing

pytest, colocated in `tests/` (`insolvia-testing` conventions): the tool
layer over in-memory ports is the pyramid's base, and
`tests/test_protocol.py` pins the MCP wire — JSON-RPC shape, the 401
challenge, the static eight-tool listing, structuredContent, the
`{error: {code}}` envelope — the way the api-client contract test pins the
REST surface. `tests/unit/test_lambda_handler.py` pins the warm-container
path: the real Mangum handler invoked twice in one process, because Mangum
runs the ASGI lifespan around every invocation and the SDK's session manager
refuses to be run twice.

CI gate: the `MCP service` job in `.github/workflows/mcp-pr.yml` (ruff, mypy
`--strict`, pytest, and the Lambda image build from the repo root).
