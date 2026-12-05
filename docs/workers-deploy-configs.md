# Workers deploy config hardening

This repo keeps two active Cloudflare Worker deploy surfaces plus one retired
root teardown config. Use these commands before pushing deploy config changes:

```bash
bunx tsc --noEmit
bun run cloudflare:mcp:dry-run
bun run cloudflare:federation:dry-run
```

The Studio worker (`workers/studio`, v4.buildwithoracle.com) was removed on 2026-12-06
with the old `frontend/`. The Studio UI is now served by the Bun server itself.

## Deploy targets

| Surface | Wrangler config | Purpose | Dry-run proof |
| --- | --- | --- | --- |
| MCP | `workers/mcp/wrangler.jsonc` | Remote MCP endpoint at `/mcp`; proxies safe tools to an Oracle HTTP backend. | `bun run cloudflare:mcp:dry-run` must show `env.MCP_OBJECT` and `env.ORACLE_URL`. |
| Federation | `workers/federation/wrangler.jsonc` | Narrow signed relay for `/api/send`, `/api/sessions`, and `/api/federation/status`. | `bun run cloudflare:federation:dry-run` must show `env.TUNNEL_URL`. |
| Root teardown | `wrangler.jsonc` | Retires the old `OracleMcpAgent` Durable Object only. | Do not use for new MCP deploys. |

## Environment variables and bindings

| Name | Surface | Where | Required | Notes |
| --- | --- | --- | --- | --- |
| `MCP_OBJECT` | MCP | Durable Object binding | Yes | Session state for Cloudflare `McpAgent`; class is `OracleMCP`. |
| `ORACLE_ORIGIN_URL` | MCP | secret | Production | Preferred HTTPS origin for the Bun API, usually a Cloudflare Tunnel or stable backend URL. |
| `ORACLE_URL` | MCP | `vars` fallback or secret | Dev/fallback | Committed placeholder only; replace or override for real deploys. |
| `ORACLE_HTTP_URL` | MCP | secret/env | Legacy fallback | Checked after `ORACLE_ORIGIN_URL` and `ORACLE_URL`. |
| `ORACLE_API` | MCP | secret/env | Legacy fallback | Last backend-origin alias. |
| `ARRA_API_TOKEN` | MCP | secret | If backend auth is enabled | Forwarded as `Authorization: Bearer ...`. |
| `ARRA_API_KEY` | MCP | secret | Legacy fallback | Used only when `ARRA_API_TOKEN` is absent. |
| `ORACLE_TENANT_ID` | MCP | var/secret | Optional | Single-tenant smoke-test default; prefer OAuth/Access claims for shared deploys. |
| `ORACLE_DB` | MCP | D1 binding | Optional | Enables tenant lookup for split/edge installs. |
| `ORACLE_TENANTS_TABLE` | MCP | var | Optional | Overrides the D1 tenant table name; defaults to `tenants`. |
| `TUNNEL_URL` | Federation | var/secret | Yes | HTTPS base URL for the narrow maw/session tunnel; not the full backend origin. |
| `FEDERATION_TOKEN` | Federation | secret | Yes | HMAC signing key. Never commit a real value. |
| `federationToken` | Federation | secret | Legacy fallback | Kept for existing Worker secrets; prefer `FEDERATION_TOKEN`. |

Keep real secrets in Wrangler or Cloudflare dashboard secrets. The committed
Wrangler files should contain placeholders only.
