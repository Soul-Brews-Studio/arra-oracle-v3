# Plugin SDK: the slots Studio holds open (2026-12-07)

Nat, 2026-12-07: *"we have to cut the slot and hold it there"* — a plugin brings its own scene (ESM, or a WASM app such
as office-8bit), gets arra's data in, and can reach back out to configure Studio and the server. This page is the
contract. Code: `frontend/src/plugins/host.ts` (SDK), `frontend/src/plugins/SceneBar.tsx` (title row),
`frontend/src/components/PluginScene.tsx` (mount), `src/routes/plugins/ui-file.ts` (files).

## Three page types

| type | `pages[]` | what it is | where it can sit |
|---|---|---|---|
| A, scene | `{ path, mjs }` | an `.mjs` that draws into a Three.js scene (`ctx.scene`, `ctx.THREE`) | `/map?view=<id>`, `/canvas?plugin=<id>`, or its own path |
| A, DOM | `{ path, mjs, "kind": "dom" }` | an `.mjs` that draws into a plain box: no scene, no WebGL renderer | its own path, `/map?view=<id>` |
| B, bundle | `{ path, bundle, css? }` | a prebuilt ESM React page; React, the router and the shared UI come from the Studio | its own path, `/map?view=<id>` |

Use A for small or visual pages (under about 300 lines, no shared components), B for data-and-forms pages that
already exist as React: it builds from the same source and keeps the component tests. "Its own path" is any
path the Studio has no page for (`/forum`, `/fixture`, `/sessions/:id`): the generic route (`App.tsx` `*`,
`frontend/src/plugins/PluginPage.tsx`) finds the page in the catalog's `pageChains` (same `:param` matcher as
`src/plugins/runtime-routes.ts`), puts it behind the plugin's gate and the same sign-in as built-in pages, and
mounts it under the header. A menu entry with that path (`menu` in `plugin.json`) is a tab like any other. A plugin
that is off shows the "plugin is off" card; a path no plugin has shows a card linking `/plugins/available`.

## Page type B: a prebuilt bundle

```json
{
  "name": "forum", "entry": "./index.ts", "tier": "extra",
  "pages": [{ "path": "/forum", "bundle": "forum.page.mjs", "css": "forum.page.css" }],
  "menu": [{ "section": "workspace", "label": "Forum", "path": "/forum" }]
}
```

The bundle's default export is `{ name, Page }` or `{ name, mount(el, ctx) }`:

- `Page` is a React component the Studio renders in its own tree, with props `{ host, options, params }`
  (`params` are the `:params` of the path). The router, base path and sign-in context reach it, so `AppLink`,
  `useBase`, `useLocation` and `useNavigate` work. It draws its own `PageShell` and `PageHeader`, as built-in pages do.
  This is the form to use. The fixture plugin (`tests/fixtures/plugin-react-page/`) is the worked example.
- `mount(el, ctx)` returns `{ dispose }` and draws into a box under the page title (`ctx = { el, host, options,
  params, api }`; `host.title()` sets the title). For a DOM module, or React in a root of its own (a second root
  has no router context: go through `ctx.host.navigate`).

**Host modules.** The bundle is built with `react`, `react-dom/client`, `react/jsx-runtime`, `react-router-dom` and
`@arra/ui` external. `frontend/index.html` has an import map that sends each to a shim in
`frontend/public/plugin-host/`, and the shim re-exports the Studio's own instance
(`frontend/src/plugins/host-modules.ts` sets `globalThis.__arraHost`). So the page holds one React, and hooks and
router context work. A bundle that inlines its own React or router breaks silently (hooks throw "Invalid hook call").
`@arra/ui` is exactly: `AppLink EmptyState PageHeader PageShell PillRow Segmented UI formatD formatN pillClass t useBase useLocale useNavTo useT` (`t`, `useT`, `useLocale` and the two formatters are the translation half: [i18n.md](i18n.md))
(`frontend/shared-ui/src/plugin-ui.ts`; a test fails when the list changes). Data goes through `host`
(`host.fetchJson`, `host.api`), never `../api/oracle`. After a lent module gains or loses an export run
`bun frontend/scripts/plugin-host-shims.ts`; a test fails while the shims on disk are stale.

`react-router-dom` is lent as a short list, not the package (the whole package would add 168 kB to the Studio bundle):
`Link NavLink Navigate Outlet useHref useLinkClickHandler useLocation useMatch useNavigate useParams useResolvedPath
useSearchParams`.

**Build.** Any bundler; mark the five specifiers external and output ESM:

```
bun build page.tsx --format=esm --target=browser --minify --outfile=forum.page.mjs \
  --external react --external react-dom/client --external react/jsx-runtime \
  --external react-router-dom --external @arra/ui
```

**Styles.** The Studio's CSS holds only the utility classes its own sources use, so a class used only by a bundle is
not in it. A bundle ships its own CSS (`css` in `pages[]`) with scoped class names, or utilities built by Tailwind
from the plugin's own sources with the Studio's `@theme` tokens (`frontend/src/index.css`); the Studio links it while
the page is mounted and removes it on unmount. The fixture's `fixture.page.css` is the plain-CSS form.

**A plugin sheet must never define a bare utility** (`.flex`, `.grid`, `.hidden`, ...). It is linked after the Studio's
own CSS at the same specificity, so a bare `.flex` beats the Studio's responsive `lg:hidden` and changes the Studio's
own header (2026-12-08: arra-ask, arra-fleet-log and arra-memory-tiers showed the phone-only Menu cluster on desktop).
Either scope every class (`.fm-row`, like arra-forum) or build Tailwind with a prefix
(`@import "tailwindcss/utilities.css" prefix(ask)` and `ask:flex` in the sources), and add the two guard tests those
three plugins carry: the built sheet defines no unprefixed class, and every utility in `page/` has the prefix.

**Served** by `GET /api/plugins/:name/ui/:file`, like `.mjs` pages: only files `pages[].mjs|bundle|css` or `ui[]`
name, only while the plugin is on.

## The page Studio gives a plugin (scenes)

```
┌ header: brand · sections ────────────────────────────────────────────────┐
│ page tabs (foldable: the chevron at the end of the title row)            │
├ title row (engine) ──────────────────────────────────────────────────────┤
│ [icon] title  meta              ← page column     controls slot →  [⌃]  │
├ scene: ctx.el (the plugin's box, canvas inside) ─────────────────────────┤
│                                                                           │
└ build footer ─────────────────────────────────────────────────────────────┘
```

- **Title row** is the engine's. A plugin fills it (`host.title`) and never draws its own header, so every plugin's
  title starts where the menu starts. Without a call it shows the plugin's menu label.
- **Controls slot**: the right end of the title row, on the canvas edge. Append elements to `host.controls`; Studio
  empties it when the scene unmounts.
- **Scene box** (`ctx.el`): everything else. The page never scrolls (SCENE_HEIGHT), so overlays can be absolute.
- **Fold**: the chevron (or `host.chrome.subnav('collapsed')`) hides the page-tab row, leaving two menu levels above
  the scene. Leaving the scene unfolds it.

**Sidebar mode** is the default (Nat 2026-12-09); the user can move the same menu to a header instead (Settings, Menu layout; `html[data-chrome="sidebar"]`,
`localStorage` `arra:chrome-layout`). The host draws it: sections are groups, pages are rows, and a plugin's `menu` entries
(`plugin.json`) appear in it with no plugin code, exactly as they appear in the header. The page, title row and scene sit to
its right, so a plugin changes nothing: it still fills `host.title` and `host.controls` and never draws a menu. Differences a
plugin can see: there is no page-tab tray (`chrome.subnav` has nothing to fold; the title row's chevron is hidden), the sidebar
folds to an icon rail (`host.chrome.sidebar('collapsed')` asks for it, e.g. a full-bleed canvas; the user's saved choice is not
touched, and leaving the page restores it), and below 1024 px it is a drawer opened from a Menu button, so the page gets the full
width. Full-screen scenes keep using `SCENE_HEIGHT`: `--app-header-h` is 0 beside a sidebar (48 px for the phone bar). The
components (`AppShell`, `AppSidebar`, `useChromeLayout`) are in `@arra/ui` for a host app; a plugin page does not mount them.
The sidebar's CSS is `sb-*` classes and `[data-sb]` attributes only, so a plugin sheet cannot override it (see Styles).

## A page module

`plugin.json` names it in `pages[]` and every file it loads beside it in `ui[]`:

```json
{
  "name": "brain-view", "entry": "./index.ts", "tier": "extra",
  "pages": [{ "path": "/map?view=brain", "mjs": "brain.mjs" }],
  "ui": ["brain-data.mjs", "brain-view.mjs"],
  "menu": [{ "section": "memory", "label": "Brain", "path": "/map?view=brain" }],
  "configSchema": { "type": "object", "properties": { "mode": { "type": "string", "default": "project" } } }
}
```

```js
export default {
  name: 'brain-view',
  mount(ctx) {
    ctx.host.title({ title: 'brain', meta: '10,322 files', icon: '<svg …/>' });
    const search = document.createElement('input');
    ctx.host.controls?.append(search);
    // draw into ctx.scene with ctx.THREE, or put DOM in ctx.el
    return { tick() {}, dispose() {} };
  },
};
```

`ctx` = `{ scene, camera, renderer, THREE, el, api, options, hooks, host }`. `options` are the plugin's settings
(configSchema values, edited on the Plugins page or with `oracle_plugin_set`).

## `ctx.host` (also `window.arraHost` while mounted)

| call | does | under it |
|---|---|---|
| `title({ title, meta?, icon? })` | fills the engine's title row | React state in PluginScene |
| `controls` | the right-hand slot element | `[data-scene-controls]` |
| `ui(file)` | URL of a file in `ui[]` (glue, `.wasm`, sprites) | `GET /api/plugins/:name/ui/:file` |
| `api(path)` / `fetchJson(path, init?)` | arra's HTTP API on the connected server (unwraps `{ data }`) | `?host=`-aware |
| `live.stats(since)` | session counters over the live socket | `WS /api/ping/ws` |
| `data(name, params?)` | a named dataset the host fetches once and shares: `map3d oracles stats metrics search` | `DATASETS`, cached 60 s |
| `navigate(path)` | go to another Studio page | history + popstate |
| `chrome.subnav('collapsed' \| 'shown')` | fold or show the page-tab row | `html[data-subnav]` |
| `chrome.sidebar('collapsed' \| 'shown')` | fold the sidebar to its icon rail or show it (sidebar layout only; not saved, lifted when the page unmounts) | `html[data-sidebar]` |
| `config.get()` / `config.set(values)` | read or change this plugin's own settings | `POST /api/plugins/catalog/:name` |
| `menu.get()` / `menu.set(sections)` | read or save the whole header menu | `/api/menu/nav` (`oracle_menu_set`) |
| `t(key, vars?)` | text in the user's language: `<plugin>.<key>` from this plugin's own catalog (`plugin.json` `i18n`), then core's `<key>`, then `en`, then the key (0.2.6, [i18n.md](i18n.md)) | `shared-ui/src/i18n/` |
| `locale()` / `onLocale(fn)` | the active language; `fn` runs when the language or a catalog changes (a `mount()` page re-reads its strings), returns the unsubscribe | same store |
| `number(n, opts?)` / `date(v, opts?)` | `Intl.NumberFormat` / `Intl.DateTimeFormat` in the active language | same store |

`config.set` and `menu.set` run the same checks as the Plugins page, the Menu editor and the MCP tools: a bad value
saves nothing and the promise rejects with the server's error.

## The WASM slot

A WASM app ships as files in its plugin folder, named in `ui[]`: the wasm-bindgen glue (`.js`), the `.wasm`
(served as `application/wasm`) and its assets (`png webp jpg svg json css`). The page module is a few lines:

```js
export default {
  name: 'office-8bit',
  async mount(ctx) {
    const canvas = document.createElement('canvas');
    canvas.id = 'bevy';                         // whatever the app's window selector expects
    canvas.style.cssText = 'width:100%;height:100%;display:block';
    ctx.el.append(canvas);
    ctx.host.title({ title: 'office' });
    const { default: init } = await import(ctx.host.ui('oracle-8bit.js'));
    await init(ctx.host.ui('oracle-8bit_bg.wasm'));
    return { dispose() { canvas.remove(); } };
  },
};
```

Build, as office-8bit's `build.sh` does: `cargo build --release --target wasm32-unknown-unknown` then
`wasm-bindgen … --target web --out-dir <plugin folder>`. The Rust side reaches the host through `window.arraHost`
(`js_sys::Reflect::get(&window, "arraHost")`, or a `#[wasm_bindgen] extern "C"` block bound to it), the same way
office-8bit's `bridge.rs` already reads `window.__oracle_agents`.

### WASM that replaces a plugin's own maths: same bytes, not "close"

brain-view moves its layout passes to `brain_layout.wasm` (raw `wasm32-unknown-unknown`, no wasm-bindgen: the page
copies positions into the module's memory, calls `relax` / `robust`, copies them back). Its rule, from Nat's "make it
exactly the same as the past": the picture must not move. JavaScript keeps a `Float32Array` but sums in f64 and
rounds only on store, so the Rust sums in f64 and stores f32; `Math.hypot` is V8's and JavaScriptCore's Kahan
algorithm, not `sqrt(x²+y²+z²)`; sorting uses `total_cmp` (-0 before +0, as a typed-array sort). Its
`tests/equiv.test.mjs` compares bytes against the JS and against the commit before WASM; an f32 build fails it.
Real brain (10,322 files, 15,304 links): identical in bun and Chrome 158; Chrome 17.8 ms JS, 6.5 ms WASM.

### office-8bit, concretely

- Its `web/bridge.js` polls maw-js for sessions and pushes them to `window.__oracle_agents()`. In the slot, that
  bridge becomes a few lines of the page module calling `host.fetchJson(...)` on arra instead of maw-js.
- Its hub page (`web/hub.html`) is replaced by the title row and the controls slot (app picker as a select).
- `?app=` selection becomes a plugin setting (`configSchema`), so the Plugins page and `oracle_plugin_set` switch it.

## The server half: `ctx.host` (SDK 0.2.8)

Everything above is the browser half. Handlers on the server get one `ctx.host` object (db, documents, vector, entities, audit, llm,
indexing, health, i18n, events, settings, tenant, menu, other plugins), numbered by the same SDK version: see [plugin-sdk-server.md](plugin-sdk-server.md).

## Trust

A plugin's files come only from local plugin folders (`~/.arra/plugins`, `~/.oracle/plugins`). A plugin there
already runs server code with full rights, so its browser module is no new trust level. A plugin from somewhere less
trusted would need an iframe and postMessage in front of the same `host` calls; not built.

**Page policy.** Studio's page runs script files of the server that serves it (`/api/plugins/:name/ui/...`) and compiles
WebAssembly. It runs no inline `<script>`, no `eval`, and nothing from a CDN; an iframe made with `srcdoc` has the same
rule. Put such script in a file under `ui[]` and take its address from `host.ui(file)`. More origins only by the server's
owner: `ARRA_PLUGIN_SCRIPT_ORIGINS` (`docs/hosted-studio-local-backend.md`).

## Next

- Server push: topics on the live socket (`{ "sub": "brain" }` → events), so a scene updates without polling.
- An `oracle_view` MCP tool that drives an open scene (search, time travel) through the same socket.
- Lend `three` and `three/examples/jsm/postprocessing/*` (`EffectComposer`, `RenderPass`, `UnrealBloomPass`) to bundles in `host-modules.ts`. The `views` plugin (Map, Planets) ships its own copy, one shared 530 kB chunk (136 kB gzip) loaded the first time a React view opens; a lent `three` would remove it. That is an SDK change.
