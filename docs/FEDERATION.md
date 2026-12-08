# Federation mesh capability provider

Federation moved out of core to the plugin **`arra-federation`**
([Soul-Brews-Studio/arra-federation](https://github.com/Soul-Brews-Studio/arra-federation), issue #3138). It was the
opt-in `federation` extension (`ORACLE_ENABLED_PLUGINS=federation`); that switch no longer does anything. Install the
plugin instead. Without it the four paths below answer 404, as they did with the old switch off.

```bash
maw plugin install Soul-Brews-Studio/arra-federation
```

No restart: the routes answer as soon as the plugin is installed. Registered nodes are kept in memory, as before; a
restart of arra forgets them. The removed peer-pairing design is not present and should not be documented as an active
operator path. See `docs/RETIRED.md` for how to get the old extension back.

The hub door (`/api/federation/hub`, `join`, `share`, `vault`, `search`, `doc/:id`, `snapshots`) shares the
`/api/federation` prefix and is the plugin `hub` (`arra plugin install Soul-Brews-Studio/arra-hub`, #3140); this plugin
owns only `status`, `capabilities` and `mesh/nodes`. Both answer side by side when both are installed.

**Auth.** When `ARRA_API_TOKEN` or `ARRA_API_KEY` is set, every plugin route, these four included, needs
`Authorization: Bearer <value>`: core checks it before it calls a plugin route (#3152). The plugin has no check of its own.

## Routes

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/federation/status` | Provider status, node counts, active capabilities. |
| `GET` | `/api/federation/capabilities` | Active capability list plus mesh node count. |
| `GET` | `/api/federation/mesh/nodes` | Registered mesh nodes. |
| `POST` | `/api/federation/mesh/nodes/register` | Register or update one mesh node. |

The default local node is registered as `local-oracle` with provider
`arra-oracle-federation`. Its capabilities include:

- `maw:hey`
- `maw:peek`
- `federation:status`
- `federation:mesh-register`
- `mcp:tools`
- `vector:proxy`

The self URL is resolved from `ORACLE_HTTP_URL`, then `ORACLE_API`, then
`http://127.0.0.1:$ORACLE_PORT` / `$PORT`, defaulting to port `47778`.

## Smoke checks

```bash
curl -sf http://localhost:47778/api/federation/status | jq
curl -sf http://localhost:47778/api/federation/capabilities | jq
curl -sf http://localhost:47778/api/federation/mesh/nodes | jq
```

Expected status shape:

```json
{
  "ok": true,
  "provider": "arra-oracle-federation",
  "nodes": 1,
  "activeNodes": 1,
  "capabilities": ["federation:mesh-register", "federation:status", "maw:hey", "maw:peek", "mcp:tools", "vector:proxy"]
}
```

Register a relay or sibling Oracle node:

```bash
curl -s -X POST http://localhost:47778/api/federation/mesh/nodes/register \
  -H 'content-type: application/json' \
  -d '{
    "id": "mesh-relay",
    "name": "Mesh Relay",
    "url": "https://relay.example.test",
    "capabilities": ["maw:hey", "maw:peek"],
    "metadata": { "role": "relay" }
  }' | jq
```

Node IDs accept letters, numbers, `.`, `_`, `:`, and `-`. URLs must be HTTP or
HTTPS. Empty metadata keys are dropped, and disabled nodes stay listed but do not
contribute capabilities.

## What not to document as current

Do not reintroduce the removed peer stack in current docs. Current operator
instructions should point to `/api/federation/*`, the mesh-node registry and the
plugin `arra-federation` only.

## Verification

The plugin repo holds the tests (`bun test --isolate tests/`, with `ARRA_CORE` pointing at an arra checkout for the
ones that run on the real app). Core keeps one test that the hub door answers the same under the shared prefix:
`bun test --isolate tests/http/federation/`.

## Related deploy docs

- [workers-deploy-configs.md](./workers-deploy-configs.md) — Workers deploy
  configuration examples.
- [deploy-production.md](./deploy-production.md) — production deploy checklist.
- [architecture/deploy-topologies.md](./architecture/deploy-topologies.md) —
  local, edge, and split-service topologies.
