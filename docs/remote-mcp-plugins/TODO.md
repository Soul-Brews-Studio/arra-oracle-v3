# remote MCP serves plugin tools — todo

Status as of 2026-12-08. `[x]` means verified by running it, not by assuming.
Tracking: TODO.md + issue #3157.

## Done — verified

- [x] Six-lens research (see SPEC.md).
      Verified: six Sonnet reports, file:line evidence, 2026-12-08.
- [x] **Baseline: count `/mcp` tools on a temp server with all plugins installed.**
      Verified: temp server `HOME=/opt/tmp/arra-3110/rmcp-home ORACLE_PORT=47860 ARRA_PLUGIN_SERVERS=off` (16 published plugins
      installed with `just install`; `GET /` says `plugins: 17, pluginMcpTools: 14`), delta `a0bad3e7`, then
      `bun mcp-client.ts 47860 <token>` (MCP SDK `StreamableHTTPClientTransport`) printed `tools/list: 35`, none of
      oracle_thread / oracle_ask / oracle_skills; `call oracle_thread` answered "moved to plugin forum ... which is not installed"
      (false: forum was installed; the hint fired because /mcp hid it). Hypothesis held: 35 core tools, 0 of the 14 plugin tools.
- [x] **Pass the runtime, delete the empty runtime, allowlist core only.**
      Verified: same temp server restarted on this branch: `tools/list: 47` = 33 core (35 minus the 2 hidden admin tools) + all 14 plugin tools.
      `call oracle_thread {"message":"hello from remote mcp","title":"rmcp proof","role":"human"}` returned `{"thread_id":1,...}`,
      `call oracle_threads` returned that thread, `call oracle_skills {"action":"sources"}` returned its sources.
      `POST /api/plugins/catalog/forum {"enabled":false}` then `tools/list: 43`, no oracle_thread*, no restart; `{"enabled":true}` then `tools/list: 47`.
      `bun test --isolate tests/http/mcp/remote-lists-plugin-tools.test.ts`: 3 pass; mutation (drop `unifiedRuntimeRef`): 3 fail.
      Surprise (also edits SPEC.md): `remoteHttpToolGroups` (http-policy.ts) filtered `enabled_tools` against the REST map too, which
      would have stripped a whitelisted plugin tool; it now drops only core names that are not remoteable. `emptyHttpPluginRuntime` had no test of its own.
- [x] **Per-tool opt-out `remote: false` in plugin.json mcpTools.**
      Verified: `bun test --isolate tests/http/mcp/remote-plugin-opt-out.test.ts tests/plugins/manifest-mcp-remote-flag.test.ts`: 4 pass;
      a real plugin folder with `remote:false` is listed on a stdio `OracleMCPServer`, absent from `/mcp` (call = "Unknown tool"). Mutations (policy ignores the flag, manifest check removed): fail.
- [x] **Moved-tool hint on /mcp** when the plugin is absent.
      Verified: `bun test --isolate tests/http/mcp/remote-moved-hint.test.ts`: 2 pass (absent: names the plugin and repo; installed: runs the tool, no hint);
      mutation (remove the hint branch in server.ts): 1 fail. Hypothesis held: the stdio hint code needed no change.
      Open finding: the hint also says "not installed" for a plugin that is installed but switched off (seen on the temp server with forum off); both transports. Listed under Next.
- [x] **Plugin admin gated remotely** (`oracle_plugin_install`, `oracle_plugin_uninstall`, `oracle_plugin_switch`, `oracle_plugin_set` writes).
      Verified: `bun test --isolate tests/http/mcp/remote-plugin-admin.test.ts`: 4 pass (default: install/uninstall hidden, 5 admin calls refused with the env name in the error;
      `ARRA_MCP_ALLOW_PLUGIN_ADMIN=1`: listed, calls reach the handler; plugin_set `{name}` alone is not an admin call; stdio unchanged). Mutations (always allow, empty write list): fail.
      Temp server: `call oracle_plugin_install {"source":"a/b"}` = "Tool oracle_plugin_install is not served over remote MCP ... set ARRA_MCP_ALLOW_PLUGIN_ADMIN=1".
- [x] **Loud name clash.**
      Verified: `bun test --isolate tests/plugins/mcp-tool-name-clash.test.ts tests/plugins/reserved-tools-match-core.test.ts`: 4 pass (warning text, `degraded` status with the reason
      that survives `init()`, the plugin's other tool still served, reserved names equal core's manifest). Mutations (no clash check, status washed out, registry not filled): fail.
- [x] **`/mcp` rate limit and remote timeout cap.**
      Verified: `bun test --isolate tests/http/mcp/remote-rate-limit.test.ts tests/http/mcp/remote-timeout-cap.test.ts tests/plugins/mcp-tool-timeout-cap.test.ts tests/http/rate-limiter/`: 11 pass.
      Limit 5/min: 3 list calls 200, the next 429 with `Retry-After`, 200 again after the window; a wrong token is 401 and opens no bucket. A tool with `timeoutMs: 200000` gets `{ maxTimeoutMs: 120000 }`
      on /mcp (none on stdio); `callMcpTool(..., { maxTimeoutMs: 50 })` cuts a 300 ms handler that allows 60 s. Mutations: fail except keying by a constant, which is equivalent while there is one shared token.
      Decision (SPEC.md): the limit counts POSTs (each JSON-RPC message), 300/min default, `ARRA_MCP_RATE_LIMIT_PER_MIN=0` off, keyed after the token is verified.
- [x] **Real client proof** against a temp server, list and call plugin tools.
      Verified: the MCP SDK Streamable HTTP client (`/opt/tmp/arra-3110/rmcp-scripts/mcp-client.ts`, port 47860, the bearer token) listed 35 tools before and 47 after, and called
      oracle_thread, oracle_threads, oracle_skills (above). `claude -p --mcp-config` was NOT run: this session's `claude auth status` says `loggedIn: false` ("Not logged in").

## Now — in flight

(empty: all eight verified above; Nat reviews before any push)

## Next — not started

- [ ] Cloudflare worker parity: the worker lists tools from the REST map (`workers/mcp/src/tools.ts:34`), so plugin
      tools stay hidden there. Unknown: whether the worker can proxy `tools/list` from the origin's `/mcp` without
      breaking its offline mode.
- [ ] Docs: a full remote MCP section. docs/UNIFIED-PLUGIN.md (249 lines, at the limit) carries the short version; the long one needs its own file.
- [x] The moved-tool hint says "not installed" for a plugin that is installed but switched off (stdio and /mcp). Should say "switched off: oracle_plugin_set enabled=true".
      Done: one function (`src/mcp/moved-tool.ts`), two callers (stdio and /mcp are the same `OracleMCPServer`). Says not installed (install step), installed but switched off
      (`oracle_plugin_set` enabled=true, or Studio > Plugins), or installed and on with the tool not served (degraded: the runtime's reason; kept off /mcp by `remote: false`; not in its plugin.json; not loaded yet).
      Tests: `tests/mcp/moved-tool-*.test.ts`, one per case.

## Deferred — decided, not scheduled

- [ ] Tenant bound to the token. Blocked on: does any remote client use more than one tenant? Revisit when a second
      tenant appears on a remote client.

## Open questions

- Should `readOnly:false` plugin tools be listed on `/mcp` when the server is not read-only? Yes (Nat: all); the token is
  the gate, and the admin tools get their own switch.
