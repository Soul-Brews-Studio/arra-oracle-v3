# Embedders and vector engines as plugins (prism, 2026-12-07)

**Problem:** a new embedder or vector engine means editing arra's core, so the engine is "strict".
**Cause:** plugins can already add pages, menu entries, HTTP routes and MCP tools at runtime, but embedders
(`src/vector/providers/`, `embedder-config.ts`) and engines (`switch` in `src/vector/factory.ts`) are lists in code.
**Fix:** give both a manifest surface (`embedders[]`, `vectorEngines[]`) backed by the HTTP contract arra already
has (`vector-proxy-v1`), add vector MCP tools next to the HTTP config routes, and keep Elysia plugins as the
*implementation* of a plugin's routes, never as the plugin system itself.

---

## 🔍 Archaeologist: what exists today

| piece | where | runtime add/remove? |
|---|---|---|
| unified plugin manifest: `mcpTools`, `apiRoutes`, `proxy`, `server`, `menu`, `pages`, `ui[]` | `src/plugins/unified-manifest.ts` | yes: `watchPluginManifests` swaps `runtimeRef` |
| plugin HTTP routes | `src/plugins/runtime-routes.ts`: one mount dispatches to the current runtime | yes |
| plugin MCP tools | `unified-loader.ts` `invoke(... source: 'mcp')` | yes |
| Studio pages from plugins | catalog `pageChains` → `PluginScene` (brain-view, 84483eda) | yes (reload) |
| extensions (jobs + hooks) | `src/extensions/define.ts` `HookMap` | boot only |
| vector engines | `factory.ts` switch: sqlite-vec, lancedb, **proxy**; `qdrant`, `chroma`, `cloudflare-vectorize` and `turbovec` left core for the plugins `arra-vector-qdrant`, `-chroma`, `-cloudflare` and `-turbovec` (#3143), registered through `vectorEngines` | the plugins' engines yes; the switch no, except `proxy` |
| engine over HTTP | `vector-proxy-v1`: `/vectors/add`, `/vectors/query`, `/vectors/stats`, `/health` | endpoint is config |
| vector config | `GET/PATCH /api/vector/config`, `POST /api/vector/config/:collection/test`, `/reload` | HTTP only |
| embedders | `src/vector/providers/` + `embedder-config.ts`, `ORACLE_EMBEDDER` | no |

## 🐛 Bug hunter: what is broken or missing

- An engine that is not in the `switch` can only arrive as `proxy`, and nothing *registers* a proxy: a human edits
  `vector-server.json` or calls `PATCH /api/vector/config`.
- No MCP tool reads or changes vector config, so an Oracle cannot pick its own engine (HTTP only).
- Embedders have no HTTP contract at all: no "embed these texts" protocol a plugin could answer.
- Extension hooks are boot-time: a plugin cannot add a hook while arra runs.

## 💀 Skeptic: what would go wrong

- **Mounting a plugin's Elysia app with `.use()`** looks natural and is wrong: Elysia compiles its route tree once,
  so a `.use()`d plugin can never be removed. That is why `runtime-routes.ts` mounts *one* dispatcher and swaps
  what it points at. A plugin may still *be* an Elysia app; the core calls `pluginApp.handle(request)`.
- **Elysia middleware (`onRequest`/`derive`) from a plugin** runs for every request, cannot be unloaded and can
  slow or break the core. Keep middleware core-only (`src/middleware/`, switches); plugins get hooks with a
  timeout (`invoke(..., timeoutMs)`), not lifecycle hooks.
- **Changing an embedder** silently invalidates every stored vector: dimensions and meaning change. Registration
  must carry `model` + `dims`, and switching must say which collections need a reindex (`embedder-identity.ts`
  already fingerprints this).

## 🏗️ Architect: before and after

```
before                                   after
factory.ts switch ── 7 engines           factory.ts ── builtins + registry.get(name)
          └─ proxy (by hand)                           └─ plugin vectorEngines[] → ProxyVectorAdapter
providers/ ── hard-coded embedders       embedders registry ── builtins + plugin embedders[] (HTTP)
HTTP /api/vector/config                  HTTP /api/vector/config + MCP oracle_vector_* (same handlers)
```

Manifest (proposal):

```json
{
  "vectorEngines": [{ "name": "my-engine", "endpoint": "http://127.0.0.1:7801", "protocol": "vector-proxy-v1" }],
  "embedders": [{ "name": "bge-m3-local", "endpoint": "http://127.0.0.1:7802/embed", "model": "bge-m3", "dims": 1024 }]
}
```

- An engine is HTTP by default (`vector-proxy-v1`), so it can be any language and runs out of process; a JS plugin
  may instead export an adapter object (`type: 'js'`), loaded the same way `apiRoutes` handlers are.
- Embedder protocol, new and tiny: `POST {endpoint}` `{ texts: string[] }` → `{ vectors: number[][], model, dims }`.
- Register = plugin enabled (catalog switch); unregister = disabled: collections on it fall back to the primary and
  the status says so. Same switch as pages and MCP tools, so UI, HTTP and MCP appear and vanish together.

## 📋 Auditor: what is left, in order

| # | step | size |
|---|---|---|
| 1 | MCP tools over the existing vector config routes: `oracle_vector_config`, `oracle_vector_set`, `oracle_vector_test` | small, no new behaviour |
| 2 | `vectorEngines[]` surface: registry in front of the `factory.ts` switch; `proxy` adapter per entry | medium |
| 3 | embedder HTTP protocol + `embedders[]` surface; reindex warning from `embedder-identity.ts` | medium |
| 4 | Studio: Vector page lists engines and embedders with their plugin and on/off | small, after 2-3 |
| 5 | hooks at runtime (plugin `hooks[]` through the same dispatcher) | later, only when a plugin needs one |

**Cross-lens summary:** the runtime plugin machinery (manifest, one dispatcher, watcher, catalog switch) already
does for pages, routes and MCP what Nat asked for embedders and engines; extend that, not Elysia's plugin system.
Elysia plugins stay as how a plugin is written, and middleware stays core-only, because neither can be unloaded.
Step 1 is safe to do now; steps 2-3 change how vectors are stored and need tests against a real second engine.
