# remote MCP serves plugin tools — spec

Remote MCP is the Streamable HTTP endpoint `/mcp` inside the arra server (`src/routes/mcp/streamable.ts`). Nat decided
on 2026-12-08 (#3157) that it serves **every** plugin tool, the same as stdio MCP.

## Why it exists

Measured on m5, 2026-12-08, delta `0b49100e` (DNA lenses, file:line in their reports):

| | tools |
|---|---|
| core tools in `src/tools/mcp-manifest.ts` | 39 |
| core tools marked remoteable (`src/tools/mcp-rest-map.ts`) | 35 |
| tools that moved into plugins (`src/catalog/moved.ts`) | 13 |
| `/mcp` today | 35, all core |
| Cloudflare worker (`workers/mcp`) today | 39: the 35 plus the 4 session tools |

**A remote agent lost 13 tools in the split and gets "unknown tool" for them.** `/mcp` was built default-deny in July
(PR #2744: `emptyHttpPluginRuntime()`, "no plugin MCP tools by default") before plugins had auth, owned tables or write
grants. No incident caused it; the moved tools fell out of remote MCP as a side effect of the split.

## Non-goals

- **Not per-user scopes or a token per tenant.** `/mcp` has one shared bearer token (`src/mcp/http-auth.ts:50-60`). Binding
  a tenant to a token is a separate design (Deferred below).
- **Not a new allowlist that plugins must opt into.** Nat said all; a plugin tool may opt OUT with `remote: false`.

## Decisions

**Reuse the server's live plugin runtime on `/mcp`** — `server.ts:134` already passes `runtimeRef` to the MCP routes;
`HttpOracleMcpServerOptions` drops it and `http-server.ts:19` hard-wires `emptyHttpPluginRuntime()`. Pass it through; delete
the empty runtime. Hot reload comes free (`plugin-runtime.ts:40` reads `ref.current`).
Consequence: `/mcp` and the Studio see the same plugins; a plugin switched off disappears from `/mcp` on the next request.

**The remote allowlist covers core tools only** — `server.ts:168` and `http-policy.ts:11` filter every name against the
REST map, which only knows core tools. A core tool must be remoteable; a plugin tool is allowed if the live registry lists
it (refused/degraded plugins and `enabled:false` tools are already left out by `pluginMcpToolsFrom`).

**Built (2026-12-08, #3157)** — `src/mcp/remote-policy.ts` holds the rules; `http-server.ts` passes `runtimeRef`; `emptyHttpPluginRuntime` is gone.
Details that were decided while building:
- `http-policy.ts` also filtered the `enabled_tools` whitelist against the REST map, which would have stripped a whitelisted plugin tool; it now drops only core names that are not remoteable.
- Plugin admin: `oracle_plugin_install` / `uninstall` are hidden from `tools/list` and refused on call; `oracle_plugin_set` stays listed, and a call carrying `enabled`, `config` or `reset` is refused.
- Rate limit: 300 POSTs per minute per bearer token (each JSON-RPC message is a POST), `ARRA_MCP_RATE_LIMIT_PER_MIN`, 0 = off; counted after the token is verified, with the counter of `src/middleware/rate-limiter.ts`.
- Name clash: the loader skips the plugin tool, warns, and the plugin's status is `degraded` with the reason (core names come from `src/plugins/reserved-tools.ts`, filled by `src/tools/mcp-manifest.ts`).
- A `/mcp` route built without a `runtimeRef` loads the plugin folders itself, like stdio; the server always passes its own.
- The moved-tool hint tells the three states apart (follow-up of the finding on the temp server, where it said "not installed" for a plugin that was installed but off): not installed (install step), switched off (`oracle_plugin_set` enabled=true, or Studio > Plugins), installed and on but the tool not served (the plugin's own reason). One function, `src/mcp/moved-tool.ts`, for stdio and /mcp.

**Everything else already applies on `/mcp`** — bearer auth before any session (`streamable.ts:25`), disabled tools,
`readOnly` mode, tenant from args/header wrapped in `runWithTenant` (`server.ts:204-218`).
Consequence: in `ORACLE_READ_ONLY` mode plugin tools that do not declare `readOnly:true` stay hidden; that is correct.

**Gate the plugin installer remotely** — `oracle_plugin_install` / `uninstall` are remoteable today, so a token holder can
make the server run code from the public index. Serving more tools does not add that risk, but it should not stay silent:
default off on `/mcp`, on with `ARRA_MCP_ALLOW_PLUGIN_ADMIN=1`.

**Fail loudly on a name clash** — `server.ts:158` drops a plugin tool whose name matches a core tool with no message.

## Constraints

- **`proxyToolCall` returns null for tools not in the REST map** (`http-proxy.ts:124-126`), so plugin tools run in-process
  on `/mcp`. Fine: `/mcp` IS the server process.
- **`host.auth.isAuthenticated(request)` has no request over MCP** (`callMcpTool` passes `body: args` only): a plugin that
  relies on it must treat MCP calls as authenticated by the bearer token.

## Deferred: tenant bound to the token

Today the token holder picks any tenant (`server.ts:213`). Plausible fix: a token per tenant. **Test first**: does any
remote client today send more than one tenant? If none, this waits.

---
DNA lenses: Archaeologist, Mechanic, Skeptic, User, Architect, Minimalist · parallel (Sonnet) · codex consult skipped (no codex team) · 2026-12-08
