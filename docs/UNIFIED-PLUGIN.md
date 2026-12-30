# Unified plugin manifest

Issue #1412 extends the plugin taxonomy from `docs/PLUGIN-TAXONOMY.md` into one
manifest shape. The goal is one `plugin.json` that can declare every capability a
plugin contributes while preserving the Installed/Wasm,
CanvasPlugin, and CLI plugin surfaces.

This started as a design-first slice: schema, migration map, reference manifest,
and validation tests. Alpha now includes the runtime loader bridge for plugin
API, proxy, menu, server, MCP tool, export, and CLI metadata surfaces.

## Manifest shape

```ts
type UnifiedPluginManifest = {
  name: string;
  version: string;
  entry: string;
  sdk?: string;
  tier?: 'core' | 'standard' | 'extra';
  enabled?: boolean;
  description?: string;
  depends?: Array<string | { [name: string]: string /* range */ }> | { [name: string]: string }; // docs/design/plugin-dependencies.md

  mcpTools?: McpToolContribution[];
  apiRoutes?: ApiRouteContribution[];
  proxy?: ProxyContribution[];
  server?: ServerContribution;
  menu?: MenuContribution[];
  cliSubcommands?: CliSubcommandContribution[];
  db?: { migrations: string; tables: string[]; adopts?: string[] }; // own tables + migrations, see docs/design/plugin-db.md

  // Back-compat aliases consumed by current loaders during migration.
  api?: { path: string; methods?: HttpMethod[] };
  lifecycle?: { start?: boolean; stop?: boolean };
  seedMenu?: boolean;
  cli?: { command: string; help: string };
};
```

The implemented TypeScript schema/normalizer lives in
`src/plugins/unified-manifest.ts`. A reference plugin manifest lives at
`docs/examples/unified-plugin/plugin.json`.

## Six capability surfaces

| Surface | Manifest key | Current owner | Unified migration |
| --- | --- | --- | --- |
| MCP tools | `mcpTools[]` | in-tree `src/tools/*` plus `src/index.ts` switch | Add dynamic MCP tool registry fed by normalized manifests. |
| API routes | `apiRoutes[]` | `src/plugins/unified-loader.ts` | Legacy `api` is normalized into `apiRoutes[]`; the loader mounts it. |
| Proxy | `proxy[]` | gateway/vector-specific config | Add generic gateway entries from manifest path → target env. |
| Serve server | `server` | lifecycle/vector-server patterns | Spawn/health-check plugin-owned server from lifecycle manager. |
| URL/menu path | `menu[]` | menu DB/plugin metadata | Seed or expose menu contribution without treating it as renderer code. |
| CLI subcommand | `cliSubcommands[]` | `cli/src/plugins/*/plugin.json` | Normalize legacy `cli` into command entries and register with CLI loader. |


## Runtime loader

`src/plugins/unified-loader.ts` is the alpha runtime bridge. The HTTP server
loads normalized manifests at boot, then registers whichever surfaces are present:

- Off means off at once (`src/plugins/plugin-on.ts`), and an off copy keeps its name: no older copy in a later folder runs instead. `"masterOnly": true` on an `apiRoutes[]`, `proxy[]` or `mcpTools[]` entry, on `api` or on `server` takes the master token only (an admin login opens just the reads core names in `LOGIN_READS`); a tool so marked is not there for a member or a paired oracle, and `host.plugins.call` refuses it when the first caller was not the owner, also from a listener or a host kept from init (`src/plugins/standing.ts`); work a handler puts in a queue carries no caller with it, so start the worker of such a queue in init and decide in the handler what may go in (`src/plugins/master-only.ts` also lists what core closes itself). Which space a request is for: ask `host.tenant`, before a streamed answer starts; `X-Oracle-Tenant` says the same, and absent or empty means no space was named. Say `true` or `false` on each: a route that says nothing is open, and named in the log at load. A plugin process gets neither arra's tokens nor the caller's login (`src/plugins/upstream.ts`).
- `apiRoutes[]` become Elysia routes that call the named handler from `entry`. `timeoutMs` overrides the handler's time limit.
  `"rawBody": true` (a route with a `POST`, `PUT`, `PATCH` or `DELETE` method) hands the handler the request's bytes untouched as
  `ctx.rawBody` (a `Uint8Array`) for any content type, with `ctx.body` undefined and `ctx.request` unread: core's JSON, text and form
  parsing is off for that route, the token guard and the body limit (`ARRA_MAX_BODY_KB`) still run first. See
  `docs/design/plugin-sdk-server.md` (host.traces, documents.put supersede/vectors: SDK 0.3.0).
- `proxy[]` become best-effort Elysia proxy routes using `targetEnv`.
- `server` entries are autostarted unless `autostart: false`, get `PORT` /
  `ARRA_PLUGIN_PORT`, must pass `healthPath` (default `/health`), and are proxied
  behind `/api/plugins/<name>/server/*`. **`autostart: false` is lazy, not off:** the
  server stays down at boot and the first request to `/api/plugins/<name>/server/*`
  (or its `/health`) starts it. A plugin that must never run unasked should not declare `server`.
  - **The server never outlives arra.** The loader runs every server command behind a small
    guard process (`src/plugins/server-guard.ts`): when arra ends in any way, `kill -9` included,
    the guard ends the plugin's whole process group within about a second. Existing plugins need no
    change. It also gets `ARRA_PARENT_PID` (the arra pid) for plugins that start workers of their own.
    `ARRA_PLUGIN_GUARD=off` runs the command unwrapped (debugging only).
  - **`ARRA_PLUGIN_SERVERS=off`** starts no plugin server in that process, at boot or on a first
    request (the request answers 503). Unset or `on` is the default. The repo's test setup
    (`tests/preload-plugin-servers.ts`) sets `off`; a test that needs a server calls
    `enablePluginServers()` from `tests/helpers/plugin-servers.ts`.
  - At boot arra reports, and does not kill, leftover servers of a previous run: processes with
    parent pid 1 whose command and working directory are a plugin's server.
- `menu[]` entries are seeded into `menu_items` as plugin-owned rows, and draw
  Studio header tabs through the plugin catalog (below).
- `mcpTools[]` are advertised by `/api/mcp/tools`, appended to MCP stdio
  `tools/list`, and dispatched through `UnifiedRuntime.callMcpTool()`.
- `cliSubcommands[]` are collected as registry metadata for the CLI loader.

Missing surfaces are skipped. Invalid or failing plugin manifests are warned and
ignored so one plugin cannot prevent the server from booting.

**Dependencies (#3162).** `depends` names the plugins a plugin needs, with an optional version range each
(`["viz-data", { "arra-sessions": ">=26.12.8" }]`). Dependencies load first. A plugin whose dependency is missing, off,
degraded or out of range, or that sits in a cycle, is `degraded` with the reason and mounts nothing; its dependents are
degraded too. Core built-ins (`viz-data`, `knowledge`, ...) count as present at arra's own version. Install fetches missing
dependencies from the plugin indexes first, and switching off or uninstalling a plugin others on depend on needs `force`.
All of it: `docs/design/plugin-dependencies.md`.

## Studio fields: the plugin catalog (2026-12-07)

Every Studio page, header tab and built-in server feature now belongs to a plugin
(`docs/design/everything-is-a-plugin.md`). Built-ins are defined in
`src/catalog/builtin.ts`; an installed `plugin.json` adds these keys:

```jsonc
{
  "name": "heat",
  "tier": "extra",
  "extends": "views",
  "menu": [
    { "section": "memory", "label": "Heat", "path": "/heat", "order": 90 },
    { "label": "Heat map", "path": "/map?view=map3d" }
  ],
  "pages": [
    { "path": "/heat", "mjs": "heat-page.mjs" },
    { "path": "/map?view=map3d", "mjs": "heat.mjs" }
  ],
  "configSchema": { "type": "object", "properties": { "heatRadius": { "type": "number", "minimum": 1, "maximum": 30 } } },
  "config": { "heatRadius": 6 }
}
```

- `menu[].section`: a header section key (`overview`, `search`, `memory`, `workspace`,
  `history`, `hub`, `settings`, or a new key, placed before Settings). No section:
  Hub. `hidden: true` (or `group: "hidden"`): listed in the Menu editor, unticked.
  `also`: more paths that light the tab.
- `pages[].mjs`: a module in the plugin's own folder, served by
  `GET /api/plugins/<name>/ui/<file>` only while the plugin is on, only when named
  here, never through a symlink out. It exports
  `{ name, hookPoints?, hooks?, mount(ctx, next?) -> { tick?, dispose? } }`;
  `ctx.options` holds the plugin's settings. On a path of its own (`/heat`, not
  `/map?view=`) the page is mounted by the generic route; add `"kind": "dom"` and it
  gets a plain box instead of a Three.js scene (no WebGL renderer).
- `pages[].bundle` (+ `css`): a prebuilt ESM React page, the same serving rules as
  `mjs`; default export `{ name, Page }` or `{ name, mount(el, ctx) }`. React, the
  router and `@arra/ui` come from the Studio. See `docs/design/plugin-sdk.md`, page
  type B.
- `configSchema` draws the form on `/plugins/<name>`; `config` gives the starting
  values. A value saved in the Studio or with `oracle_plugin_set` wins.
- `extends`: the child is on only while its base is. A menu entry on a base path
  relabels that tab, a setting the base has gets a new default, and a page on a
  base path wraps the base module (`next(ctx)` lets the base draw). Anything on a
  new path stays the child's own.
- `enabled: false` is the default until someone chooses; the choice lives in the
  settings row `plugin_state`, not in the file.

List with `GET /api/plugins/catalog` or MCP `oracle_plugins`; change with the
Plugins page, `POST /api/plugins/catalog/:name` or MCP `oracle_plugin_set`.
Install from GitHub with `POST /api/plugins/install` or MCP `oracle_plugin_install`
(`owner/repo`, optional `ref`; cloned into `$MAW_PLUGINS_DIR` or `~/.maw/plugins`;
starts off unless `enable: true`). Uninstall with `POST /api/plugins/uninstall` or
MCP `oracle_plugin_uninstall`: the folder moves to `.removed/`, nothing is deleted;
built-ins are turned off instead. Off
takes the plugin's tabs and its pages at once (refused with 409 while a plugin that is on depends on it, unless `force: true`). An
installed plugin's MCP tools and API reload at once; a built-in plugin's routes
and jobs follow at the next restart.

## MCP tool runtime

Plugin MCP tools use the normalized manifest as their definition and the named
entry export as their handler:

```ts
type RegisteredMcpTool = {
  pluginName: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  group: string;              // e.g. "canvas" or "plugin:<name>"
  readOnly: boolean;
  enabled?: boolean;          // false = do not register or invoke
  enabledByDefault: boolean;
  remote?: boolean;           // false = not on remote MCP (/mcp); stdio still lists it
  call(args, ctx): Promise<ToolResponse>;
};
```

Runtime flow:

1. `loadUnifiedPlugins()` discovers and normalizes plugin manifests.
2. Tools with `enabled: false` are skipped before registration.
3. For each active `mcpTools[]` item, the runtime records public metadata and a
   `(plugin, handler)` invoker.
4. HTTP browsers see core + active plugin tools at `GET /api/mcp/tools`.
5. MCP stdio builds a fresh registry for each list/call, so plugin tools can be
   advertised, called, disabled, or removed without editing core tool code.
6. `runtime.reload()` re-scans plugin dirs in place; callers that hold the
   runtime object see added/removed MCP tools on the next list/call.

`runtime.reload()` mutates the existing `mcpTools` array, plugin registry, and
invoker map. API route additions still need the HTTP app to remount routes; use
reload for MCP tool in/out and restart/remount for newly added route surfaces.

`enabledByDefault: false` is softer than `enabled: false`: the tool remains
registered and callable when explicitly enabled by config, but it is not listed
by default. Use `enabled: false` to plug a tool out completely while keeping the
manifest entry documented. `remote: false` keeps a tool off Streamable HTTP `/mcp`, which serves every other active
plugin tool (hot reload included) and refuses plugin install/uninstall and `oracle_plugin_set` writes unless
`ARRA_MCP_ALLOW_PLUGIN_ADMIN=1`; it cuts a call at 120 s.
A tool named like a core tool is skipped with a warning and a `degraded` reason on its plugin. See docs/remote-mcp-plugins/SPEC.md.

### Toggle integration (#1372)

Set `enabled: false` on a plugin MCP tool to keep it declared but completely
plugged out of runtime registration, registry metadata, and invocation.
Static tool toggles remain backed by `TOOL_GROUPS`. Plugin tools are filtered at
manifest-load time by `enabled: false`, then at MCP registry time by their own
`enabledByDefault` flag and by explicit `disabled_tools` / `enabled_tools`
entries when the runtime tool name is present.
Future strict allow-list work can pass plugin names as an additional known-tool
set:

```ts
getDisabledTools(config, { extraToolNames: registry.toolNames() })
```

Resolution should stay the same:

1. disabled groups;
2. `disabled_tools` blocklist;
3. `enabled_tools` whitelist (additive — pair it with the complementary
   `disabled_tools` for a strict allow-list).

There is no `allowed_tools` key. It was written by the settings API but never
read by the loader; #2822 removed it rather than leaving a lever that looks
authoritative and does nothing.

Manifest `group` is inert display metadata and must stay that way — it is not
validated against `TOOL_GROUPS` and steers no enablement. Existing config files
keep working because no static tool names change.

## Mapping existing plugin types

- **ServerPlugin** (the old loader) is retired: built-ins are
  `src/extensions/index.ts`, installed manifests go through
  `src/plugins/unified-loader.ts`.
- **InstalledPlugin/WasmPlugin** remains the local install/menu scanner. It can
  read unified `menu[]` later, but it should not execute renderer or MCP code.
- **CanvasPlugin** remains frontend bundled renderer code for the built-ins. An
  installed plugin may add `.mjs` page modules from its own local folder (decided
  2026-12-07: local plugin dirs only, nothing fetched from elsewhere, no React).
- **CLI plugins** keep their current `cli` key until the CLI loader consumes
  `cliSubcommands[]` directly.

## Non-goals for this slice

- No restart/backoff supervisor changes for plugin-owned servers.
- No npm package extraction.
- No subdomain deploy work.