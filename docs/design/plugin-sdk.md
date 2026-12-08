# Plugin SDK: the slots Studio holds open (2026-12-07)

Nat, 2026-12-07: *"we have to cut the slot and hold it there"* — a plugin brings its own scene (ESM, or a WASM app such
as office-8bit), gets arra's data in, and can reach back out to configure Studio and the server. This page is the
contract. Code: `frontend/src/plugins/host.ts` (SDK), `frontend/src/plugins/SceneBar.tsx` (title row),
`frontend/src/components/PluginScene.tsx` (mount), `src/routes/plugins/ui-file.ts` (files).

## The page Studio gives a plugin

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
| `config.get()` / `config.set(values)` | read or change this plugin's own settings | `POST /api/plugins/catalog/:name` |
| `menu.get()` / `menu.set(sections)` | read or save the whole header menu | `/api/menu/nav` (`oracle_menu_set`) |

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

## The server half: `ctx.host` (SDK 0.2.0, #3133)

Everything above is the browser half (`frontend/src/plugins/host.ts`, reports `sdk.version` as `window.arraHost.sdk.version`).
The server half is one object, `ctx.host`, passed to every plugin handler (API routes, MCP tools, `init`, `destroy`)
beside `ctx.config` and `ctx.signal`. Code: `src/plugins/sdk/` (`version.ts`, `types.ts`, `host.ts`, one file per member),
`src/plugins/unified-invoke.ts`. Types for plugin repos: `docs/sdk/plugin-sdk.d.ts`, generated by
`bun scripts/gen-plugin-sdk.ts` and held fresh by a test; a plugin repo copies it and never imports `@/...`.

**A contract, not a sandbox.** A plugin runs in the server process with full rights (`error-containment.ts` says it is
not a security boundary). `host` says what a plugin relies on, so it can be reviewed, versioned and replaced; a plugin
that imports core directly still can.

| member | what it does | built on |
|---|---|---|
| `host.sdk` | `{ version, has(feature) }` | `sdk/version.ts` |
| `host.plugin` | `{ name, version, dir, dataDir }`; `dataDir` = `ORACLE_DATA_DIR/plugins/<name>`, created on first read | `config.ts` |
| `host.config` | `get()`: the manifest `config` with what the Plugins page or `oracle_plugin_set` saved on top, read at call time (`ctx.config` is the same merge) | `catalog/state.ts` |
| `host.log` | `info/warn/error(msg, fields)` to stderr, tagged `[plugin:<name>] [<X-Request-Id>]` | `middleware/correlation.ts` |
| `host.db` | `all`, `get`, `run`, `transaction(fn)` on core's connection. Read-only unless `write: ["db"]`: reads run with `PRAGMA query_only`, so SQLite refuses a smuggled write. `transaction` is synchronous | `db/index.ts` |
| `host.tenant` | `id()`, `where(alias)` = `{ clause, params }`, `dataPath(p)` | `middleware/tenant.ts` |
| `host.documents` | `search`, `get`, `list`, `learn`, `supersede`: the tools behind `oracle_search/read/list/learn/supersede`, same tenant rules, same JSON (a test holds them equal); `learn` keeps the psi file it writes. A tool error throws | `tools/*` |
| `host.events` | `on(topic, fn)` returns the unsubscribe; `emit(topic, payload)` | `sdk/events.ts` |
| `host.settings` | `get(key)`, `set(key, json)` in the `settings` table as `plugin:<name>:<key>`; `null` deletes | `db/index.ts` |
| `host.menu` | `get()`, `set(sections)` (needs `write: ["menu"]`) = `oracle_menu`, `oracle_menu_set` | `tools/menu.ts` |
| `host.plugins` | `call(plugin, handler, args)`, only for a plugin named in `depends` | `unified-invoke.ts` |

### Asking for members: the `host` block

```json
{ "sdk": "^0.2.0", "host": { "needs": ["db", "documents.search", "events"], "write": ["db"] } }
```

`sdk`, `plugin`, `config` and `log` are always there. The rest only when named in `needs`: `db`, `tenant`, `events`,
`settings`, `menu`, `plugins`, `documents` (all five) or one of `documents.search|get|list|learn|supersede`. `write` may
name `db` and `menu`. A `needs` or `write` name this SDK does not have makes the plugin `degraded` with a named error
(`plugin "x" needs host.teleport, which SDK 0.2.0 does not have`) and none of its surfaces mount. Capability names are
public surface: renaming one is a minor bump.

### Versioning

`SDK_VERSION = '0.2.0'`; `GET /api/plugins/sdk` answers `{ version, features }`. Below 1.0 a minor bump may break a
plugin and a patch never does. The `sdk` range is checked with `Bun.semver.satisfies` for a plugin that **has a `host`
block**: one asking for a newer SDK (or an older minor, since `^0.1.0` excludes 0.2.0) is `degraded` with both numbers in
the message, warned once per discovery, and never runs. A plugin **without** a `host` block keeps its `sdk` advisory as
before: `~/.maw/plugins` is shared with maw-js, whose plugins say `^1.0.0`, and refusing them here would take their menu
items and routes away. Bun's semver is lenient (a garbage range counts as satisfied).

### Events

Topics are strings; listeners run in subscription order and one that throws is contained. A plugin subscribes to
`core:*` or to `<plugin>:<topic>` as written (a bare topic means its own), and emits only under its own name
(`core:` is refused). Core emits `core:plugin-loaded` `{ plugin, version, dir }` after a plugin's `init`,
`core:plugin-destroyed` `{ plugin, reason }` on stop (`shutdown` | `reload` | `disabled`), `core:document-learned`
`{ id, file, pattern, source?, project? }` (`oracle_learn` over MCP, `POST /api/learn`, `host.documents.learn`; not yet a learn
through trace-distill or a session summary) and `core:document-superseded` `{ oldId, newId, reason }`. The old
`plugin:loaded` and `plugin:destroyed` on `event-bus.ts` fire too. A plugin's listeners are dropped when its runtime
stops, so `init` subscribes again after a reload. **The bus is per process**: the HTTP server and the stdio MCP server
each have one, and an event emitted in one does not reach the other's listeners.

### Timeouts, abort, reload

- `timeoutMs` on an `apiRoutes[]` or `mcpTools[]` entry (integer, 1 to 600000) overrides the 5000 ms default
  (`ARRA_PLUGIN_TIMEOUT_MS`) for that handler: an LLM call or an upload needs more. **HTTP is capped separately**:
  the global request timeout is 30 s (`ARRA_REQUEST_TIMEOUT_MS`), so a route that must run longer needs that raised too.
- A timeout rejects the call but cannot stop the work. `ctx.signal` aborts at that moment: a long handler should pass it
  to `fetch` and check `signal.aborted`.
- Reload: after `plugin.json` changes (what the watcher sees), the next call re-reads the entry file. Bun keys modules
  by path and ignores `?query`, so this evicts the entry from `require.cache`; the plugin's own relative imports stay
  cached, and the old module stays in memory until restart.

### Vector engines

`"vectorEngines": [{ "name": "my-engine", "protocol": "vector-proxy-v1", "endpoint": "http://127.0.0.1:7801" }]` adds an
engine to a registry in front of the `switch` in `src/vector/factory.ts` (`src/vector/engine-registry.ts`): a name the
registry knows is built first, the seven built-ins stay in the `switch`. `ORACLE_VECTOR_DB=my-engine` or
`adapter: "my-engine"` in `vector-server.json` picks it. The engine speaks `vector-proxy-v1`; without an `endpoint`,
a plugin with a `server` block is the engine (reached through this server's plugin proxy). A plugin cannot register a
built-in name or one another plugin holds; core can, which is how #3143 moves an adapter out. Not yet: the `PATCH
/api/vector/config` route and `oracle_vector_set` still validate `adapter` against the built-in list.

### Known limits

- `host.db` is core's one connection with no table fence yet: `write: ["db"]` may touch any table. #3132 narrows it
  through `setHostDbWriteGuard` (`sdk/db.ts`).
- The stdio MCP server loads plugins in its own process: its `host.db` is its own connection and its events are its own.
- Plugin MCP tools are not served over Streamable HTTP (`src/mcp/http-policy.ts`): that is a policy (remote HTTP exposes
  only `remoteableMcpRestMap`), not a bug, and needs an owner decision before it changes.

## Trust

A plugin's files come only from local plugin folders (`~/.arra/plugins`, `~/.oracle/plugins`). A plugin there
already runs server code with full rights, so its browser module is no new trust level. A plugin from somewhere less
trusted would need an iframe and postMessage in front of the same `host` calls; not built.

## Next

- Server push: topics on the live socket (`{ "sub": "brain" }` → events), so a scene updates without polling.
- An `oracle_view` MCP tool that drives an open scene (search, time travel) through the same socket.
- Map as an external plugin on this contract (it is a built-in page today).
