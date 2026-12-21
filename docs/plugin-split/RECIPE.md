# Plugin split: the extraction recipe (#3135)

Every wave 1 and wave 2 issue of epic #3128 moves one feature out of core the same way. An issue says "follow
`docs/plugin-split/RECIPE.md`" and lists only what is special to its feature. Facts below were measured at `a43b2549`
(the forum cluster is the worked sample; paths are real).

What exists and what does not yet (check before you rely on it):

| piece | where | state |
|---|---|---|
| plugin repo template | `Soul-Brews-Studio/arra-plugin-template` (local until pushed) | built |
| gate | `scripts/plugin-split-gate.ts`, tests in `tests/build/plugin-split-gate/` | built |
| plugin-owned tables | #3132 | wave 0, not merged when this was written |
| `ctx.host` API, `timeoutMs`, sdk check | #3133 | wave 0 |
| plugin pages outside `/map` | #3134 | wave 0 |
| `src/catalog/moved.ts` and the 404 hint (`src/middleware/not-found.ts`), pinned by `tests/build/moved-features.test.ts` | #3135 follow-up | built |
| `just golden` | #3135 follow-up | not built: the justfile has no `golden` recipe, do not cite it as existing |

## 1. Shape of a plugin repo

Repo `Soul-Brews-Studio/arra-<feature>`, created from the template (`gh repo create ... --template
Soul-Brews-Studio/arra-plugin-template`). The plugin `name` equals the built-in catalog name (`forum`, `fleet-log`,
`sessions`): the saved on/off and settings live in `settings.plugin_state` under that name, and a built-in def and an
installed `plugin.json` with the same name merge into one plugin with source `builtin+installed`
(`src/catalog/resolve.ts`, `working()`), so the choice survives the move.

Install clones the whole repo (`src/catalog/install.ts`, `git clone --depth 1`), so every built file is committed.
The layout, the three template tests (`hygiene`, `manifest`, `contract`) and the `justfile` recipes (`check`, `test`,
`install`) are in the template README; do not reinvent them.

## 2. Phase A: plugin first, core untouched

One PR or one commit per numbered step. Core is not edited in phase A except to export a helper phase B needs.

1. Create the repo from the template. Copy the code with its history noted in the first commit message
   (`copied from arra-oracle-v3 <sha>: src/routes/<cluster>/ ...`). Handlers use only their context (`ctx.host` once
   #3133 lands, until then `ctx.config` and their own files). A plugin never imports `@/...`: `just check` and the gate fail it.
2. Declare every old URL as an `apiRoutes` entry with the SAME path and methods. A plugin route path may be any
   absolute path, so the plugin can serve `/api/threads` itself. Declare every old tool as an `mcpTools` entry with the
   same `name` and `inputSchema`. Export each handler by name and never `default` (the loader calls `default` when a
   name is missing, which hides a typo).
3. Menu: same `section`, `label`, `path`, `order` as the built-in def (`src/catalog/builtin.ts`). Page: see #3134.
   A React page (`frontend/src/pages/<x>`) must be rewritten as a `.mjs` module (or a bundle, option B); that is the
   biggest per-feature item and belongs in the feature issue.
4. Parity: record what core answers today, then make the plugin answer the same bytes. Until `just golden` exists,
   write `tests/golden/<method>-<path>.json` by calling core at the old commit (`createApp` + `app.handle`, all methods,
   representative params, error cases, every tool input and output, the page route's HTML shell status) and diff the
   plugin's answer, through `createApp` so the global chain (`/api/v1/...` rewrite, response envelopes) is included.
   Return a `Response` when status or body must match exactly: a thrown error answers `{ ok:false, error }` 500.
5. Run the plugin with core's own routes disabled (`ORACLE_DISABLE_EXTENSION=<name>`) and repeat the golden diff.
6. Run the gate (section 6). Add the index entry and open the PR to `arra-plugins` (section 5).

## 3. Phase B: remove the feature from core

One core PR. The order matters: a fixed core route wins over a plugin route (`src/plugins/runtime-routes.ts`), and a
plugin MCP tool with a built-in's name is dropped (`src/mcp/plugin-tools.ts`, `pluginMcpToolsFrom`), so the built-in
must go in the same change that the plugin takes over. Find every touch point with these commands; `<c>` is the
cluster, `<t>` a tool name, `<p>` a path prefix.

| touch point | find it | edit |
|---|---|---|
| the cluster's own files | `git ls-files \| rg "(^\|/)<c>(/\|\.)"` (forum: 20 files, incl. `src/forum/`, `src/tools/forum.ts`, `frontend/src/api/forum.ts`, `frontend/src/pages/forum/`, `tests/forum/`, `tests/http/forum/`) | delete |
| route cluster | `src/routes/<c>/` and its `routes.gen.ts` | delete, `bun scripts/gen-routes.ts` |
| extension | `src/extensions/<c>/`, `BUILTIN_EXTENSIONS` in `src/extensions/index.ts` | delete, drop the import and the list entry |
| server mount | `rg -n "<c>" src/server.ts src/extensions/routes.ts` (`apiModules`) | drop the cluster |
| MCP tool files | `src/tools/<tool>.ts`, `src/tools/mcp-manifest.ts` | delete, drop defs and handlers |
| tool groups | `src/config/tool-groups-core.ts` (`TOOL_GROUPS`, `TOOL_PLUGINS`, group flags) | drop the group |
| remote MCP | `src/tools/mcp-rest-map.ts` (`remoteableMcpRestMap`), `tests/mcp/http-proxy-*` | see risk R4 |
| aliases | `src/mcp/aliases.ts` (`arra_*`, `muninn_*` prefixes keep resolving) | keep as is |
| catalog def | `src/catalog/builtin.ts` (def and its menu) | delete (section 4) |
| Studio pages | `frontend/src/plugins/pages.tsx` (`PLUGIN_PAGES`), the page folder | delete |
| nav | `src/menu/studio-nav.ts` (built from `BUILTIN_PLUGINS`), `frontend/shared-ui/src/baked-menu.ts` | regenerate the baked copy |
| tests pinning the shape | `rg -ln "<c>\|<t>" tests/build tests/mcp tests/docs tests/http/plugins` | see below |
| docs with counts | `rg -n "[0-9]+ (MCP )?tools" README.md docs/mcp-tools.md docs/API-REFERENCE-INDEX.md`, `rg -n "<p>" docs/openapi.json docs/http-api-reference.md` | recount from `/api/v1/mcp/tools`, regenerate `bun scripts/export-openapi.ts` |

Tests that pin the old shape, found for forum (the list for another cluster comes from the `rg` above):
- `tests/build/route-clusters-mounted.test.ts`: `REQUIRED_SEGMENTS` names every first path segment that must be
  mounted (forum is `thread` and `threads`); removal "is a deliberate act", so delete the segments and say why in the PR.
- `tests/build/studio-nav-default.test.ts` and `tests/build/nav-map.test.ts`: the default nav and the baked copy.
- `tests/build/file-size.test.ts`: `GRANDFATHERED` may only shrink; delete the entry of a file you removed
  (`src/tools/forum.ts` was in it at 332 lines).
- `tests/mcp/tool-registry-invariant.test.ts` (group flags), `tests/mcp/http/streamable-auth.test.ts`, `tests/mcp/support/server.ts`.
- `tests/docs/readme-claims.test.ts` and `claude-md-claims.test.ts`: README/CLAUDE.md claims such as "37 tools".
- `tests/http/plugins/catalog-set.test.ts`: uses `forum` as a sample built-in; pick another or a fixture.
- the cluster's own tests: move them into the plugin repo as the contract and golden tests.

Phase B gate (all must be green on the integrated base, not only in the worktree; CLAUDE.md P9):
`bunx tsc --noEmit`, `bun run build` (also checks `cli`), `bun test --isolate tests/build/ tests/mcp/ tests/http/plugins/`
and the other `tests/<dir>/` groups the removed files touched. Report the core lines removed (baseline: `src/` 75,601
lines in 1,016 `.ts` files at `afadb45b`) and the test files moved.

## 4. Shims, menu and catalog

- **Old URLs**: the plugin serves them (phase A). After removal, `/api/v1/...` rewrite and envelopes still apply.
- **Old tool names**: the plugin declares them; list them in the plugin README so an agent can find them.
- **Plugin not installed yet** (built): `src/catalog/moved.ts` is the table, one line per moved plugin (`repo`,
  `paths`, `tools`); the 404 handler (`src/middleware/not-found.ts`) answers a moved path that no core or plugin route
  serves with the hint, and `tests/build/moved-features.test.ts` fails when a listed path is still served by core. Add
  the plugin's line in the phase B PR. A database that still holds rows of an adopted table says "N rows wait for the
  plugin"; nothing is dropped (#3132).
- **Catalog def**: delete the built-in def, or reduce it to a stub with `moved` and no pages or menu while the table
  does not exist. Same plugin name keeps on/off and settings.
- **Menu**: decision of this recipe (owner may veto): the tab follows the install. `GET /api/menu/nav` is built from
  the catalog, which includes installed plugins' menus (`src/menu/nav-store.ts`), so the plugin's `menu` entry (same
  `section`, `label`, `path`, `order`) supplies the tab and the built-in def's entry leaves `DEFAULT_NAV`
  (`src/menu/studio-nav.ts`) and the baked copy (`frontend/shared-ui/src/baked-menu.ts`). No placeholder tab for a
  plugin nobody installed. `menu_items` rows with `touchedAt` set (a person edited them) are never overwritten
  (`unified-menu-seeder.ts`), so an edited menu keeps its order after the move.
- **Pages**: same path; mechanics in #3134.

### `docs/RETIRED.md` row (same change as the removal)

Columns: `when | what | stopped | record (restore with) | succeeded by | why`. Tables are never listed as dropped,
because nothing is dropped.

```
| 2026-12-09 | `src/routes/forum/` (4 routes), tools `oracle_thread*`, built-in def `forum` | route and tools removed from core at <commit> | `git show <last-commit-with-it>:src/routes/forum/routes.gen.ts` (a folder: `git checkout <last-commit-with-it> -- src/routes/forum`) | `Soul-Brews-Studio/arra-forum` tag `vX.Y.Z` | one sentence: why this does not belong in core |
```

## 5. The `arra-plugins` index entry

Repo `/opt/Code/github.com/Soul-Brews-Studio/arra-plugins`: `index.json`, `check.ts` (CI runs `bun check.ts`).
Rules of `check.ts`: `name` `^[a-z0-9][a-z0-9-]{0,63}$`, `repo` `owner/repo`, `provides` non-empty from `page menu mcp api
cli server embedder`, `description` 1-500 characters, `minArra` text if present, no other keys, entries sorted by
`name`. Add the entry in sorted place:

```json
{ "name": "forum", "repo": "Soul-Brews-Studio/arra-forum", "provides": ["api", "mcp", "menu", "page"],
  "description": "Threads between people and oracles: /api/thread(s), the oracle_thread tools and the Forum page.", "minArra": "<first core version with the host pieces the plugin uses>" }
```

`provides` must be what the manifest provides (the gate compares them). Tag the plugin; set `minArra`; `bun check.ts`
prints `ok`; PR to `arra-plugins`.

## 6. The gate

```
bun scripts/plugin-split-gate.ts <plugin-dir> --url "GET /api/threads" --url "POST /api/thread" \
  --tool oracle_thread --tool oracle_threads --index <arra-plugins>/index.json [--old old.json] [--max-lines 250] [--json]
```

`old.json` is `{ "urls": [...], "tools": [...] }`; keep it in the feature issue. Exit 0 when nothing fails, 1 when a
check fails, 2 on bad arguments. It checks:

| check | fails when |
|---|---|
| `loader` | the loader's `normalizeUnifiedPluginManifest` or the catalog reader (`readInstalled`, what `installPlugin` runs) refuses `plugin.json`, or the entry is missing or escapes the folder |
| `handlers` | a handler named by a route, tool, cli command or lifecycle is not a named function export (and says so when `default` would hide it) |
| `shims` | an old URL (method and path, `:param` matches) or an old tool name is not declared |
| `size` | a `.ts .tsx .mjs .js .json .md .yml` or `justfile` over 250 lines (skips `node_modules`, `dist`, `tests/golden`, lock files) |
| `core-imports` | plugin code (outside `tests/`) imports `@/`, `@tools/` or `@tests/` |
| `tests` | `tests/` holds no test; warns when `hygiene`, `manifest`, `contract` or `tests/golden/` are missing |
| `index` | with `--index`: the entry is missing, malformed, unsorted, named differently or lists other `provides` |

It does not run the plugin's tests (`just test`) and does not prove byte parity (that is `tests/golden/`). A green gate
plus green `just check test` plus a golden diff is the bar for opening the phase B PR.

## 7. Install directory: facts and recommendation

Measured on this machine at `a43b2549`, nothing changed:

| who | reads or writes | code |
|---|---|---|
| unified loader and catalog scan | `<cwd and parents>/.maw/plugins`, `$MAW_PLUGINS_DIR`, `~/.maw/plugins`, `~/.arra/plugins`, `~/.oracle/plugins`, in that order, plus `src/plugins` at server start | `src/plugins/plugin-dirs.ts`, `src/server.ts:158` |
| `installPlugin` (REST `POST /api/plugins/install`, MCP `oracle_plugin_install`) | writes `$MAW_PLUGINS_DIR`, else `~/.maw/plugins` | `src/catalog/install.ts:24` |
| `uninstallPlugin` | refuses a plugin whose folder is not `<installDir>/<name>` | `install.ts:86` |
| `arra-cli plugin init` and `install <path>` | `~/.arra/plugins` | `cli/src/plugins/plugin/index.ts:9` |
| `arra plugin install` (wasm/artifact installer) | `~/.oracle/plugins` (`ORACLE_PLUGIN_HOME`) | `cli/src/commands/plugins-install.ts` |
| legacy toggle `POST /api/plugins/:name` (writes `enabled` into `plugin.json`) | looks only in `~/.arra/plugins`, `~/.oracle/plugins`, or `$ARRA_PLUGIN_DIRS` | `src/routes/plugins/manifest-state.ts:7` |
| hot-reload watcher | the same dirs as the loader when started by the MCP runtime | `src/mcp/plugin-runtime.ts:20` |

On this machine the loader finds 31 plugins in `~/.maw/plugins` (53 folders there, 22 skipped with "symlink escapes
plugin root") and 6 in `~/.arra/plugins` (time-travel, skills, brain-view, brain-wasm, office-8bit, arra-embed-chippy).
Consequences:
- A plugin hand-installed in `~/.arra/plugins` (every example) cannot be removed by `uninstallPlugin`: it answers
  "lives in ..., outside the install dir".
- The first directory wins for a name found twice, and `~/.maw/plugins` is scanned before `~/.arra/plugins`: a stale
  copy in `~/.maw` silently shadows an update in `~/.arra`. `installPlugin` refuses a name it finds in any dir, so only
  hand copies can collide.
- A symlinked plugin folder that leaves the plugins dir is skipped, so `just install` must copy (the template does).
- `arra plugin install owner/repo` in the template README and the issue is the maw/REST install; the CLI command of
  that name today installs wasm artifacts or a local path. Say `maw plugin install owner/repo` or the MCP/REST tool
  until the CLI matches.

Recommendation (a decision for the owner, no code changed here): one default, `~/.arra/plugins`, for plugins of
arra's own family.
1. `installDir()` becomes `$ARRA_PLUGINS_DIR`, else `$MAW_PLUGINS_DIR`, else `~/.arra/plugins`: it is the folder
   `arra-cli plugin init/install` already use and holds every worked example, and `~/.maw/plugins` is maw's own
   (53 folders, mostly other tools' plugins).
2. `uninstallPlugin` accepts a plugin inside any of the loader's user dirs (`~/.maw`, `~/.arra`, `~/.oracle`), moving
   it to `<that dir>/.removed/`. This is needed whichever default wins, because `maw plugin install` keeps writing to
   `~/.maw/plugins`.
3. `just install` and the README keep `~/.arra/plugins` (they already do).
Until that lands, wave issues install with `just install` or `maw plugin install` and do not call `uninstallPlugin`
on a hand-copied plugin.

## 8. Open risks every move inherits (from #3135)

- R1 upgrade path: a user who updates core loses the feature until the plugin is installed. Owner decision before wave 1
  (banner, `moved` hint, preinstall in Docker). Installing must not run code (`install.ts`), so no auto-install on boot.
- R2 `docs/openapi.json` and `/api/docs/json` shrink: plugin routes are not in `app.routes` until the loader documents them (#3133).
- R3 `route-clusters-mounted` pins the route segments by hand (`REQUIRED_SEGMENTS`); the plugin's golden test is the only proof the cluster is served again.
- R4 plugin tools are not served over Streamable HTTP (`src/mcp/http-policy.ts`): a tool that is `remoteable` in
  `mcp-rest-map.ts` loses remote access when it moves, unless #3133 decides otherwise. State it in the feature issue.
- R5 the contract and golden tests need a core checkout: CI clones arra at `minArra` (network and time cost unmeasured).

## 9. Vector routes (#3160): what stays in core

Decided in #3160 (the vector route split decision sheet); nothing moves and nothing is deleted.
- **All 45 routes in `src/routes/vector/` stay in core.** Indexing, choosing a collection and search are core.
- **The vector sidecar loads plugin engines** (#3291, `src/vector/sidecar-engines.ts`): once at boot, no `init()`, only
  the manifest's `enabled` is read, and a sidecar deployment gives an engine an explicit `endpoint`. The limits are
  written at the top of that file; tests in `tests/unit/vector/sidecar-engines-*.test.ts`.
- **Cost trio stays** (`GET /api/vector/cost-estimate`, `GET /api/vector/costs`, `POST /api/vector/costs/usage`):
  core Studio screens call them (`VectorIndexCost.tsx`, `VectorFirstRun.tsx`) and they belong to "index and choose a
  collection". A move would need a new plugin repo, a release and a degraded Index card, for no caller gain.
- **Fanout, fanout cache (GET and DELETE) and entity search stay**: they are search routes, keeping them costs nothing,
  and a move is blocked by host SDK methods that do not exist (fanout config, supersede status, entity collection read).
- **Documents (`GET /api/vector/documents`) stays**: the move was optional and needs an SDK patch plus the plugin page
  work of #3134.
