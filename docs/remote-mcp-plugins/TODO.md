# remote MCP serves plugin tools — todo

Status as of 2026-12-08. `[x]` means verified by running it, not by assuming.
Tracking: TODO.md + issue #3157.

## Done — verified

- [x] Six-lens research (see SPEC.md).
      Verified: six Sonnet reports, file:line evidence, 2026-12-08.

## Now — in flight

- [ ] **Baseline: count `/mcp` tools on a temp server with all plugins installed.**
      สมมติฐาน: /mcp lists only core tools → คาดหวัง: 35 tools, none of oracle_thread / oracle_ask / oracle_skills
      ตรวจสอบ: JSON-RPC `tools/list` over `/mcp` with the bearer token on a temp server (free port, temp HOME)
- [ ] **Pass the runtime, delete the empty runtime, allowlist core only.**
      สมมติฐาน: these 3 changes are enough → คาดหวัง: tools/list = core 35 + every installed plugin tool (≥ 13 + oracle_skills)
      ตรวจสอบ: same tools/list; `oracle_thread` call returns threads; a switched-off plugin's tool disappears without restart
- [ ] **Per-tool opt-out `remote: false` in plugin.json mcpTools.**
      สมมติฐาน: one manifest flag is enough → คาดหวัง: a fixture tool with remote:false is listed on stdio, absent on /mcp
      ตรวจสอบ: loader + /mcp test with the fixture
- [ ] **Moved-tool hint on /mcp** when the plugin is absent.
      สมมติฐาน: the stdio hint code applies → คาดหวัง: calling oracle_thread with forum uninstalled answers "moved to plugin forum"
      ตรวจสอบ: /mcp test with the plugin absent
- [ ] **Plugin admin gated remotely** (`oracle_plugin_install`, `oracle_plugin_uninstall`, `oracle_plugin_set` writes).
      สมมติฐาน: an env switch is enough → คาดหวัง: off by default on /mcp (clear error), on with ARRA_MCP_ALLOW_PLUGIN_ADMIN=1; stdio unchanged
      ตรวจสอบ: /mcp test both ways
- [ ] **Loud name clash.**
      สมมติฐาน: a warning plus a status reason is enough → คาดหวัง: a plugin tool named like a core tool is logged and shown as `degraded` reason on that plugin
      ตรวจสอบ: loader test with a clashing fixture
- [ ] **`/mcp` rate limit and remote timeout cap.**
      สมมติฐาน: reuse the existing rate limiter → คาดหวัง: N calls/min per token then 429; plugin `timeoutMs` capped at 120 s on /mcp
      ตรวจสอบ: middleware test; a 200 s timeoutMs tool is cut at 120 s
- [ ] **Real client proof**: `claude mcp add --transport http` against a temp server, list and call one plugin tool.
      สมมติฐาน: the SDK client sees plugin tools → คาดหวัง: oracle_thread and oracle_skills listed and callable
      ตรวจสอบ: `claude -p` with the temp MCP config, or the MCP SDK client in a script

## Next — not started

- [ ] Cloudflare worker parity: the worker lists tools from the REST map (`workers/mcp/src/tools.ts:34`), so plugin
      tools stay hidden there. Unknown: whether the worker can proxy `tools/list` from the origin's `/mcp` without
      breaking its offline mode.
- [ ] Docs: remote MCP section (what is served, the opt-out, the admin switch, the rate limit).

## Deferred — decided, not scheduled

- [ ] Tenant bound to the token. Blocked on: does any remote client use more than one tenant? Revisit when a second
      tenant appears on a remote client.

## Open questions

- Should `readOnly:false` plugin tools be listed on `/mcp` when the server is not read-only? Yes (Nat: all); the token is
  the gate, and the admin tools get their own switch.
