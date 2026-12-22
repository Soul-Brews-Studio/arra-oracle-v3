# Docker MCP Toolkit

Arra ships two runtime Docker targets (plus a `test` target for CI):

| Target | Image tag | Purpose |
|---|---|---|
| `http-server` | `ghcr.io/soul-brews-studio/arra-oracle-v3:http` (also `:http-alpha`) | Long-running HTTP writer on port `47778`; sets `ORACLE_HOST=0.0.0.0` |
| `mcp-stdio` | `ghcr.io/soul-brews-studio/arra-oracle-v3:stdio` (also `:stdio-alpha`) | Stdio MCP server for Docker MCP Toolkit / Gateway; no port |

The tags are pushed on pushes to `alpha`, and a manual `workflow_dispatch` run publishes the same tags from
whatever ref it runs on (`.github/workflows/docker-publish.yml`); there is no `:latest`. The stdio target sets `ORACLE_LOG_TARGET=stderr` so JSON-RPC stays clean on stdout. Both run as
user `bun` with `HOME=/data`, `ORACLE_DATA_DIR=/data` and `VOLUME /data`. Network, tokens and backup:
[DOCKER-OPERATE.md](DOCKER-OPERATE.md).

## Local smoke tests

```bash
# HTTP server target (default)
docker build -t arra-oracle-v3:http --target http-server .
docker run --rm -p 127.0.0.1:47902:47778 -v arra-oracle-data:/data arra-oracle-v3:http
curl -fsS http://localhost:47902/api/health

# MCP stdio target
docker build -t arra-oracle-v3:stdio --target mcp-stdio .
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}' \
  | docker run -i --rm -v arra-oracle-data:/data arra-oracle-v3:stdio
```

## Vector sidecar

There is no vector-sidecar Docker target and no `vector` compose profile: the image holds `dist/` and
`dist-cli/`, not `src/vector-server.ts`. To run the sidecar, start it from a source checkout
(`bun run vector`; port from `VECTOR_PORT`, else the config's `8081`) and point the server at it with `VECTOR_URL`. The sidecar binds
`127.0.0.1` unless `VECTOR_HOST` is set (`src/vector/sidecar-host.ts`); it has no login, so set
`VECTOR_HOST=0.0.0.0` only on a private network. The `host` field that `/api/vector/config` shows is not
used for binding.

FTS5 remains local to the core server. If the vector sidecar is unavailable, hybrid search returns local FTS5 results with `vectorAvailable: false`.

## Docker MCP Gateway (stdio clients)

The repo includes a custom Docker MCP catalog at [`deploy/docker/arra-oracle.yaml`](../deploy/docker/arra-oracle.yaml). For a local Gateway run:

```bash
mkdir -p ~/.docker/mcp/catalogs
cp deploy/docker/arra-oracle.yaml ~/.docker/mcp/catalogs/arra-oracle.yaml

docker mcp gateway run \
  --catalog arra-oracle.yaml \
  --servers arra-oracle \
  --transport stdio
```

For local development before GHCR/package visibility is available, build the stdio image locally and change the catalog `image:` field to `arra-oracle-v3:stdio`.

```bash
docker build --target mcp-stdio -t arra-oracle-v3:stdio .
perl -0pi -e 's#ghcr.io/soul-brews-studio/arra-oracle-v3:stdio#arra-oracle-v3:stdio#' \
  ~/.docker/mcp/catalogs/arra-oracle.yaml
```

## n8n / SSE Gateway recipe

n8n talks to HTTP/SSE endpoints, not stdio. Run Docker MCP Gateway with SSE transport and point n8n's MCP node at the Gateway URL.

```bash
# Terminal 1: start the Gateway on a non-conflicting port.
MCP_GATEWAY_AUTH_TOKEN="$(openssl rand -hex 24)"
export MCP_GATEWAY_AUTH_TOKEN

docker mcp gateway run \
  --catalog ~/.docker/mcp/catalogs/arra-oracle.yaml \
  --servers arra-oracle \
  --transport sse \
  --port 8811 \
  --long-lived
```

Then in n8n:

1. Add an MCP Client node.
2. Transport: SSE.
3. Server URL: `http://localhost:8811/sse`.
4. Header: `Authorization: Bearer $MCP_GATEWAY_AUTH_TOKEN`.
5. Enable the `oracle_*` tools you want to expose to the workflow.

Use `--long-lived` for n8n so the Gateway does not pay container cold-start cost on every workflow step. Arra persists state in the `arra-oracle-data:/data` Docker volume.

## Optional semantic embeddings

Arra works without Ollama via SQLite FTS5. Ollama is the default embedder (`ORACLE_EMBEDDER` unset), but the image has none, and `localhost` inside the container is the container. To enable vector embeddings, make Ollama reachable and set `OLLAMA_BASE_URL` in the catalog. `ORACLE_EMBEDDER=none` turns the embedder off. The `gemma-ane` model runs on the Apple Neural Engine of a Mac host and is not available in a Linux container.

Typical host Ollama value:

```yaml
env:
  - name: OLLAMA_BASE_URL
    value: "http://host.docker.internal:11434"
```

## HTTP writer mode

For fleet-style single-writer operation, run the HTTP image separately and point the stdio container at it:

```bash
docker run -d --name arra-http \
  -p 127.0.0.1:47778:47778 \
  -v arra-oracle-data:/data \
  ghcr.io/soul-brews-studio/arra-oracle-v3:http
```

Then set this in the catalog env block. On Linux a `127.0.0.1`-only publish is not reachable through
`host.docker.internal` (it needs `--add-host=host.docker.internal:host-gateway` and points at the bridge, not host
loopback); Docker Desktop may forward it to host loopback, which is unconfirmed. The portable route is a shared user network: add
`--network arra-net --name arra-http` to the command above after `docker network create arra-net`,
run the stdio container on `arra-net` too, and use the container name:

```yaml
- name: ORACLE_API
  value: "http://arra-http:47778"
```

The catalog's `allowHosts` (`deploy/docker/arra-oracle.yaml`) lists only `host.docker.internal:11434`, so also add
`arra-http:47778` there. The catalog has no network field, so how to put a Gateway-launched stdio container on
`arra-net` is unconfirmed; `docker run` with `--network arra-net` is the route read from the code.

If the HTTP server has a token, give the stdio container `ARRA_API_TOKEN` with the same value
(`-e ARRA_API_TOKEN`); the proxy sends it as the bearer to whatever `ORACLE_API` names. It sends
`ORACLE_MCP_HTTP_TOKEN` only to a loopback address, so that variable does not help across
containers (`src/mcp/http-proxy.ts`).

If `ORACLE_API=embedded`, the stdio container opens `/data/oracle.db` directly. That is fine for Docker MCP Toolkit's single-container usage; use HTTP writer mode when multiple MCP processes share the same SQLite database.
