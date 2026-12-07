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

## Trust

A plugin's files come only from local plugin folders (`~/.arra/plugins`, `~/.oracle/plugins`). A plugin there
already runs server code with full rights, so its browser module is no new trust level. A plugin from somewhere less
trusted would need an iframe and postMessage in front of the same `host` calls; not built.

## Next

- Server push: topics on the live socket (`{ "sub": "brain" }` → events), so a scene updates without polling.
- An `oracle_view` MCP tool that drives an open scene (search, time travel) through the same socket.
- Map as an external plugin on this contract (it is a built-in page today).
