# Modular backend architecture (#2227)

Arra Oracle's backend target is modular, not a monolith. Cloudflare Workers stay
thin at the edge, the installable backend runs as the `maw arra` plugin surface,
vector storage/search runs inside that process, and MCP
tools plug in or out through unified plugin manifests.

## Target diagram

```mermaid
flowchart TD
  Clients[Studio UI / Claude / agents / maw-js]
  Edge[Layer 1: CF Workers edge\nStudio static assets\nAPI/MCP/canvas proxy\nedge auth/cache]
  Backend[Layer 2: maw arra plugin backend\nmaw arra serve\nREST API via plugin contracts\nunified-loader runtime]
  Vector[Layer 3: vector store, in process\nsqlite-vec / LanceDB]
  Plugins[Layer 4: MCP plugin packages\ncore + community tools\ninstall / reload / remove]

  Clients --> Edge
  Edge -->|ORACLE_ORIGIN_URL / cloudflared / HTTPS| Backend
  Backend --> Vector
  Backend -->|InvokeContext + plugin.json| Plugins
  Plugins -->|registered MCP tools| Backend
  Edge -->|/mcp streamable HTTP proxy| Backend
```

## Layer responsibilities

| Layer | Owns | Must not own |
| --- | --- | --- |
| CF Workers edge | Studio static assets, `/api/*` proxying, remote `/mcp` entry, `workers/canvas` standalone canvas routes, lightweight auth/cache, public routing. | Local SQLite, LanceDB files, heavy indexing, plugin package discovery, long-lived backend state. |
| `maw arra` plugin backend | Backend process lifecycle, Elysia REST routes, tenant/auth middleware, plugin registration, MCP tool registry, the vector store. | Browser asset hosting as primary concern, direct Cloudflare-only assumptions. |
| Vector store | Embeddings and vector collections (`sqlite-vec`, `lancedb`), inside the backend process. | HTTP product routes, MCP protocol, edge routing, plugin install UX. |
| MCP plugin system | Core/community tool manifests, tool enable/disable/reload, `InvokeContext` handlers, API/menu/MCP surface projection. | Starting the whole backend by accident, bypassing tenant/auth context, hardcoding tool lists in Workers. |

## Layer 1: CF Workers edge

Workers are the public, low-latency shell:

- `workers/studio` serves the canonical `frontend/dist` Studio build and forwards
  `/api/*` to the backend.
- `workers/mcp` exposes a remote MCP endpoint and proxies safe tool calls to the
  backend.
- `workers/canvas` (`ui-canvas-oracle-studio`) serves `canvas.buildwithoracle.com`
  plugin pages/registries and proxies non-canvas `/api/*` to `ORACLE_API_BASE`.
- Future plugin endpoints can be edge routes only when they stay stateless or
  proxy to the backend.

Workers should be replaceable by Vercel or another frontend host. `frontend/` is
the canonical Studio app; there is no production `web/` Astro app in this repo.
Workers do not own the database, local filesystem, LanceDB, or unified plugin
installation.

## Layer 2: `maw arra` plugin backend

The backend should be started and managed through the installable maw plugin:

```bash
maw arra serve --port 47778
```

The backend owns product behavior:

- route registration and middleware order;
- tenant scoping and backend auth;
- plugin discovery through unified-loader;
- API, menu, MCP, proxy, export, and plugin server surfaces;
- vector-store selection.

Current alpha can start the backend from the in-repo ARRA plugin `serveCli()`
path, which still launches `bun run server`. The target is to preserve that
runtime behavior while making the external `maw arra serve` install/discovery
path the operator-facing entrypoint.

## Layer 3: vector store

The backend opens `sqlite-vec` or `lancedb` itself (`src/vector/factory.ts`). There is no vector server process
and no vector HTTP protocol. Embedding can still run in a separate service (the embedder contract).

## Layer 4: MCP plugin system

MCP tools are a runtime projection of plugin packages, not a hardcoded edge list.
The unified plugin manifest is the source of truth:

```json
{
  "mcpTools": [
    { "name": "oracle_example", "handler": "run", "enabledByDefault": true }
  ]
}
```

The backend loads core tools plus plugin tools, rejects unsafe name collisions,
and exposes the resulting registry to stdio MCP, HTTP MCP catalogs, and remote
MCP proxy paths. Plugin reload should allow adding/removing tools without editing
core server code.

## Request flows

### Studio API call

1. Browser loads Studio from Workers or Vercel.
2. Browser calls `/api/search` on the same origin.
3. Edge host rewrites to the maw plugin backend.
4. Backend applies auth/tenant middleware and runs the route.
5. If semantic search is needed, backend queries its vector store.

### Remote MCP tool call

1. Claude/agent connects to the Worker `/mcp` endpoint.
2. Worker handles MCP transport and proxies tool execution to backend HTTP.
3. Backend dispatches to a core or plugin MCP tool through unified-loader.
4. Tool handlers use `InvokeContext`, tenant context, and the vector store.

### Plugin install/remove

1. Operator installs or removes a plugin package in the maw/plugin directory.
2. Backend reloads unified-loader state.
3. API routes, menus, MCP tools, proxies, and plugin servers update from the
   manifest.
4. Workers keep proxying; they do not need a deploy for every tool change.

## Boundary contracts

- **Edge -> backend:** `ORACLE_ORIGIN_URL` HTTPS origin, bearer/tenant headers,
  `/api/*`, `/mcp` proxy paths, no direct DB access. See
  [`cloudflared-origin-contract.md`](./cloudflared-origin-contract.md).
- **Backend -> plugins:** `plugin.json` surfaces plus `InvokeContext`; plugin
  errors degrade one surface, not the whole backend.
- **MCP clients -> tools:** tool schema and tool response contracts remain stable
  even when the implementation comes from a plugin.

## Design rules

1. CF Workers are the edge shell, not the brain; `workers/canvas` is the canvas subdomain shell.
2. `maw arra serve` is the operator entrypoint for the backend.
3. Vector search runs in the backend process; FTS5 is the floor when it is unavailable.
4. MCP tools are installable plugin surfaces, not a fixed core list.
5. Tenant/auth context crosses every boundary explicitly.
6. Each layer can be tested or replaced without redeploying all other layers.

## Readiness markers

- Workers can serve Studio, Canvas, and remote MCP while proxying to the backend.
- The backend can start through the ARRA maw plugin and report `/api/health`.
- MCP plugin tools can be added, reloaded, disabled, and removed without core
  edits.
- An end-to-end smoke covers Workers -> backend -> plugin MCP
  tool dispatch.
