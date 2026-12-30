# Design: everything is a plugin, some plugins are core

Status: built, 2026-12-07 (steps 1-6 below; step 7 is next). Proposed the same day; Nat's go was "build list
above ... go until finish ... make we can config and list over mcp". Paper: "arra Studio — Plugins", Style guide
page, artboard "11 Architecture · everything is a plugin (proposed)"; the Menu editor is artboard "09 /menu ·
Studio header as rows".

This continues two earlier designs instead of replacing them:

- `docs/design/core-middleware-extensions.md` (2026-12-03): small core, middleware, extensions; one loader
  for built-in extensions and installed plugins; frontend extensions with `routes`, `menu`, `slots`. Its
  phase 5 (Studio) was never built, because the Studio lived in ui-oracle until 2026-12-05.
- `docs/UNIFIED-PLUGIN.md` (#1412): one `plugin.json` with `tier?: 'core' | 'standard' | 'extra'` and six
  surfaces. Its non-goal stands: no dynamic, unsigned React/Three code from a manifest.

## Why now

Nat asked on 2026-12-07 why the Menu editor shows two lists, which pages could be plugins, whether Map 3D
and Planets are plugins, and how a plugin could be changed or extended. The answers:

- Three module systems exist and never meet:
  - **server plugins**, `src/plugins/` + plugin dirs: 32 found on the dev server. 30 are CLI only; `arra`
    and `oracle-dig` declare `menu[]`, which lands in `menu_items`, which the Studio header never reads.
  - **extensions**, `src/extensions/`: 25 built-in features with routes, jobs and hooks. No menu, no pages.
  - **visual plugins**, `frontend/public/plugins/*.mjs`: 7 Three.js modules (`map3d`, `graph3d`, `cube`,
    `galaxy`, `solar`, `torus`, `wave`) mounted by `PluginScene.tsx` and `Canvas.tsx`. Pages, but no
    manifest, no API, no menu.
- The header menu is a fourth, separate thing: `src/menu/studio-nav.ts` + one settings row
  (`studio_nav`, commit 1139b207). The route menu (`menu_items`, `GET /api/menu`) still exists beside it.
- So Map 3D and Graph 3D were plugins already (visual ones). Map and Planets were React pages in the build.
  Since 2026-12-08 (#3144) all four are pages of the one installed plugin `views`; core keeps `viz-data` and the
  `/map?view=` shell (see "The visualization plugins, split").

## Proposal

One manifest, read by one loader, for every module. The core keeps only what cannot be a plugin:
database, auth, tenants, the plugin loader, the menu builder, settings and the MCP host.

| Tier (existing enum) | Meaning | Examples |
| --- | --- | --- |
| `core` | ships with arra, cannot be removed, some can be turned off | viz-data, search, knowledge, dashboard, admin |
| `standard` | ships with arra, on by default, can be turned off | forum, sessions, pulse, hub, canvas, feed, schedule, ask, memory-tiers, oracle-dig |
| `extra` | installed with `maw plugin install owner/repo` | fleet-log (moved out of core, #3147), arra, solar, proxmox, relic, herdr, atlas, and the other CLI plugins |

### Manifest additions

On top of the six surfaces in `UNIFIED-PLUGIN.md`:

```jsonc
{
  "name": "views",
  "tier": "standard",
  "depends": ["viz-data"],
  "pages": [{ "path": "/map?view=map3d", "mjs": "map3d.mjs" }],
  "menu": [{ "section": "memory", "label": "Map 3D", "path": "/map?view=map3d", "order": 30 }],
  "configSchema": { "type": "object", "properties": { "map3dSpread": { "type": "number", "minimum": 1, "maximum": 40 } } },
  "config": { "map3dSpread": 8 },       // installed manifests: values; built-ins declare fields in src/catalog/builtin.ts
  "hooks": ["nodeColor"],               // points a child plugin may fill
  "extends": null                       // or the name of a base plugin
}
```

- `pages`: `react` names a component in the Studio build; `mjs` names a module with the existing
  `{ name, mount(ctx) -> { tick, dispose } }` contract.
- `menu`: `section` is a header section key. This replaces the route menu's `group`/`parentId`.

### The visualization plugins, split

Map, Planets and Map 3D all read the same map data (`/api/map3d`, with `/api/map` as fallback); Graph 3D reads
`/api/graph`. So the split is one data plugin in core and one views plugin outside it:

| Plugin | Page | Needs |
| --- | --- | --- |
| `viz-data` | none: `GET /api/map`, `/api/map3d`, `/api/graph` (core: the DB, the vector proxy, the worker-thread cache) | core |
| `views` (`Soul-Brews-Studio/arra-views`) | `/map?view=map`, `?view=planets` (also `/planets`), `?view=map3d`, `?view=graph3d` | viz-data |

Until 2026-12-08 these were four built-in plugins (`map`, `planets`, `map3d`, `graph3d`). They became one because the
installer clones one repo into one folder under one manifest name. Each view has its own switch in the plugin's
settings (`mapEnabled`, `planetsEnabled`, `map3dEnabled`, `graph3dEnabled`); the Map 3D and Graph 3D settings are
`map3dSpread/Limit/Spin` and `graph3dRadius/Spin` (one plugin has one flat settings object). Saved `plugin_state` and
`studio_nav` ids of the four old names are rewritten once at server start by `src/catalog/migrate-views.ts`
(backup: settings row `views_migration_backup`). A child plugin that says `"extends": "map3d"` or `"graph3d"`
extends `views` (`EXTENDS_ALIAS` in `src/catalog/extends.ts`) and wraps the page path it names.

Core keeps the shell: `/map?view=<id>` is served by `frontend/src/pages/Memory.tsx`, which asks the catalog which
plugin has a page on that path (`views`, time-travel, brain-view). With no `?view=` the first view that is on opens,
in the order of the Memory header; with none installed a card links to the available plugins.

Turning `views` off removes its four tabs and views; turning one view off in its settings removes that view only.

### How the header is built

1. Every enabled plugin's `menu` entries, grouped by `section`, sorted by `order`.
2. The Menu editor's saved changes on top: moved, renamed, hidden. Saved as changes keyed by plugin and
   path, not as a whole copy of the menu, so a new plugin's tab still shows up (marked `new`).
3. A plugin that is off takes its tabs and pages with it.

This retires both the route menu and the whole-menu `studio_nav` blob. The Menu editor becomes the single
row list drawn in Paper ("09 /menu · Studio header as rows").

## Changing a plugin: settings, extend, replace

Lightest first.

1. **Settings, no code.** The plugin lists `config` with a schema; Settings draws the form. Only the
   check exists today (`src/plugins/config-schema.ts`); the form does not.
2. **Extend, a child plugin.** A plugin names `"extends": "views"` (or the old `"map3d"`, which means the same). It inherits the base's pages, API,
   menu and config, and writes only what differs: new `config` defaults, a new label, or code that wraps
   the base:

   ```js
   // heat.mjs, named in the child's pages[] on the base's path "/map?view=map3d"
   export default {
     name: 'heat',
     mount(ctx, next) {
       const view = next(ctx);   // the base draws
       addHeatLayer(ctx);        // the child adds
       return view;
     },
     hooks: { nodeColor: (item, earlier) => (item.hot ? 0xff5500 : earlier?.(item)) },
   };
   ```

   No `import base from 'plugin:views'`: the Studio loads the chain (base first) and hands each wrapper `next`,
   so a child never imports its base and a base can change file without breaking it.

   On the server the same idea is the `alter` hook from the 12-03 design: a value threaded through each
   plugin in dependency order. The base promises its hook names (`nodeColor`, `layers`, `onPick`); a child
   that only uses those keeps working when the base changes. Same idea as a Drupal sub-theme or a
   WordPress child theme.
3. **Replace, same name wins.** Works today for server plugins: `unified-loader.ts` keeps the first
   plugin of a name it sees (lines 82-98), and the dirs are searched in this order
   (`plugin-dirs.ts`, `server.ts:171`): `./.maw/plugins` up the tree, `$MAW_PLUGINS_DIR`,
   `~/.maw/plugins`, `~/.arra/plugins`, `~/.oracle/plugins`, then the plugins shipped in `src/plugins`.
   `.mjs` pages cannot be replaced yet: they load only from the Studio build.

## Decisions (2026-12-07; the goal said decide without asking)

1. **Browser code from installed plugins: local plugin dirs only.** A plugin in those dirs already runs on
   the server with full rights, so its page module is no new trust level. Served by
   `GET /api/plugins/:name/ui/:file` (`src/routes/plugins/ui-file.ts`): only a file the manifest names in
   `pages[].mjs` (or a wrapper on its base's page), inside its folder (a symlink out is refused), while the
   plugin is on, `nosniff`. Nothing is fetched from elsewhere; signatures can come later if remote installs
   ever serve pages. No React from manifests: React pages stay in the build.
2. **A tab with no section goes beside the Plugins page** (`src/catalog/sections.ts`, `nav-build.ts`), wherever the
   Menu editor put that page; Settings when it is not in the menu. Only `arra` is affected: its one tab opens its own
   settings. It went to Hub first, and that broke Hub: the Hub page drew its own tabs (Status, Topology, …) into the
   header tray, so a second Hub tab gave the tray two owners, one row with two underlines (Nat, 2026-12-07). Hub's
   tabs are now the hub plugin's menu entries (`/hub?tab=topology`, …) and only the menu fills the tray; a page's own
   `tabs` show under its title only in apps without the section header. A key that is not built in makes a new
   section before Settings.
3. **Required: `search`, `knowledge`, `dashboard`, `admin`, `viz-data`.** Every other plugin, `views`
   included, can be turned off. Without these five the Studio has no home, no search, no memory, no
   way back to the Plugins page, or no data for the four map views.

## Steps, as built

1. **Header from manifests.** `src/catalog/` resolves built-ins (`builtin.ts`), installed `plugin.json`s
   (`installed.ts`) and the saved switches and settings (settings row `plugin_state`) into one list
   (`resolve.ts`). `nav-build.ts` builds the header from it; the Menu editor's layout (`studio_nav`, now
   `{ v: 2, sections, hidden }`, tabs named `plugin:path`) sits on top. A menu saved before (an array) is read
   as a menu sent by hand. The default header has 7 sections and 36 tabs (40 before the four map views left the build): the 33 from before plus Hub's own 7, minus the four views
   (`tests/build/studio-nav-default.test.ts`).
2. **`viz-data`** is a core plugin. `map3d.mjs` and `graph3d.mjs` (now in the `views` plugin) read `ctx.options`
   (map3dSpread, map3dLimit, map3dSpin, graph3dRadius, graph3dSpin) and call `ctx.hooks.nodeColor`.
3. **The map views** were React page plugins in the build (`map`, `planets`); since #3144 they are bundles of `views`.
   `/map` shows the view whose plugin is on, and a view whose plugin is off says why with a link to `/plugins/<name>`.
4. **Extend**: `extends.ts` alters the base (relabel a tab, new setting defaults, wrapper modules on its
   pages) for each child that is on, base first; `PluginScene` mounts the chain.
5. **Standard plugins**: every page outside the core is gated by its plugin (`frontend/src/plugins/pages.tsx`,
   `PluginGate`); a built-in plugin's switch also turns its server extensions off at the next start
   (`extensionSwitch()`), an installed one's routes and MCP tools at once (`setUnifiedPluginSwitch`).
6. **Route menu retired from the Studio.** The Menu editor is the row list from Paper: drag tabs and
   sections, rename in place, untick to hide, custom tabs and sections, reset. `GET /api/menu` and its routes
   stay for the CLI and other apps; it never drew the Studio header.

Over MCP, the whole cycle (Nat: "start with the list then ... enable/disable/install/uninstall"):

| Do | MCP tool | HTTP |
| --- | --- | --- |
| list | `oracle_plugins` (`name`, `tier`) | `GET /api/plugins/catalog` |
| on, off, settings, reset | `oracle_plugin_set` | `POST /api/plugins/catalog/:name` |
| many on or off at once (`names`, or `all` + `except`) | `oracle_plugin_switch` | `POST /api/plugins/catalog-switch` |
| install from GitHub (starts off) | `oracle_plugin_install` (`source`, `ref`, `enable`) | `POST /api/plugins/install` |
| uninstall (folder to `.removed/`) | `oracle_plugin_uninstall` (`name`) | `POST /api/plugins/uninstall` |

Built-ins cannot be uninstalled; off is their uninstall. The Plugins page does the first two.

## Step 7, next: a plugin that is a whole Elysia app

From Nat's 2026-12-07 question about chaining Elysia apps into one process (`new Elysia().use(app)` per
package, a prefix per app, a host rewrite in front). arra already composes its own clusters that way and
gives plugins three server doors: `apiRoutes` (handlers in-process), `server` (own process, health-checked,
proxied) and `proxy`. The missing one is an `app` surface: the manifest names a module whose default export
is an Elysia instance, mounted under a prefix arra forces (`/api/plugins/<name>`), switched like the rest.

- For light APIs. Heavy or crash-prone work (transcribe, OCR, index) stays a `server` sidecar: one Bun
  process has one event loop, and one sync block stalls every app in it.
- Installed from GitHub (`maw plugin install owner/repo`), not a package registry.
- A host rewrite only for public domains behind a tunnel; on the tailnet a path is enough.
