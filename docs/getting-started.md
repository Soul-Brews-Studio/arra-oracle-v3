# Getting started

The detail behind the [README](../README.md) quick start: what each step does, how to stop and
restart, the MCP clients, the hub and passkeys, what ships, the architecture, and the source
development path. For your own notes on one machine, without Docker or a server, see
[An arra of your own](./OWN-ARRA.md).

## Docker quick start, step by step

You only need Docker, `curl`, and a notes folder. The README block starts the HTTP server,
mines `~/notes`, and runs the first search. No local Bun install, API key, schema choice, or
vector service is required.

### 1. Run Arra Oracle

The first half of the README block exports the settings and starts the container:

- `ARRA_PORT` (default `47778`), `ARRA_URL`, `ARRA_CONTAINER` (default `arra-oracle`),
  `ARRA_VOLUME` (default `arra-oracle-data`), `ARRA_NOTES_DIR` (default `$HOME/notes`).
- The image is `ghcr.io/soul-brews-studio/arra-oracle-v3:http`. Data lives in the volume at `/data`.
- Your notes folder is mounted read-only at the same path inside the container.

If port `47778` is busy, run `export ARRA_PORT=47878` first. If your notes live somewhere
else, set `ARRA_NOTES_DIR=/path/to/notes` before `docker run`.

### 2. Mine your notes

Use the CLI bundled inside the running container, so ingestion writes to the same Docker
volume as the server:

```bash
arra() {
  docker exec "$ARRA_CONTAINER" bun dist-cli/index.js "$@"
}

arra mine ~/notes
```

Re-running `arra mine` is safe: unchanged Markdown, MDX, and text files are skipped with
deterministic IDs. If you pointed `ARRA_NOTES_DIR` somewhere else, run
`arra mine "$ARRA_NOTES_DIR"`.

### 3. Open the UI

Simple Mode is the browser entry point:

```bash
echo "${ARRA_URL}/simple"
```

Simple Mode shows health, save/search actions, and links to advanced surfaces.

### 4. Search

Use the UI search box, or call the HTTP API directly:

```bash
curl -sfS "${ARRA_URL}/api/v1/search?q=runbook&mode=fts&limit=5"
```

For grounded answers with citations, install the `ask` plugin first (`POST /api/plugins/install {"source":"Soul-Brews-Studio/arra-ask","enable":true}`, or the Plugins page, Available tab), then:

```bash
curl -sfS "${ARRA_URL}/api/v1/ask" \
  -H 'content-type: application/json' \
  -d '{"q":"What did I write about runbooks?","limit":5,"llm":false}'
```

`"llm": false` keeps the answer extractive and local.

## Stop, restart, or inspect

```bash
curl -sf "${ARRA_URL}/api/health"
docker logs "$ARRA_CONTAINER"
docker stop "$ARRA_CONTAINER"
```

Restart later by re-running the `docker run` block. Your memory remains in the Docker volume
named by `$ARRA_VOLUME`.

When a request hangs or the server feels slow, two switches name the cause in the log:
`ORACLE_LOG_REQUEST_START=1` logs each request as it starts, and
`ORACLE_LOG_SLOW_SQL_MS=500` logs any SQL statement slower than 500 ms with its call site.

## MCP clients with Docker

Use the stdio image when a desktop or agent needs Oracle MCP tools. It can share the same
Docker volume as the HTTP server:

```bash
claude mcp add arra-oracle -- docker run --rm -i \
  -e ORACLE_LOG_TARGET=stderr \
  -v "${ARRA_VOLUME:-arra-oracle-data}:/data" \
  ghcr.io/soul-brews-studio/arra-oracle-v3:stdio

claude mcp list
```

The MCP server lists 32 tools: search, read, learn, list, recap, concepts and
supersede; sessions and traces (forum threads come with the `forum` plugin); the hub and vault (`oracle_hub`,
`oracle_vault`, `oracle_status`); and calls to other MCP servers (`oracle_mcp_call`). `oracle_ask` comes with the `ask` plugin.
See [mcp-tools.md](./mcp-tools.md) and [DOCKER-MCP-TOOLKIT.md](./DOCKER-MCP-TOOLKIT.md).

## Hub, other machines, and passkeys

- **Share memory between machines.** `arra init` gives a folder its own `.arra/` index. On
  one machine, `arra serve --hub` turns it into a hub. That machine runs `arra hub invite`,
  and the others use the invite code with `arra join`. See [Vault + hub](./vault-hub.md).
- **Reach it from another machine.** A server started from source listens on `127.0.0.1`
  only (the Docker image sets `ORACLE_HOST=0.0.0.0`). Over Tailscale, put HTTPS in front
  of it: `tailscale serve --bg --https=47778 http://127.0.0.1:47778`. Or set `ORACLE_HOST`.
- **Sign in with a passkey.** Touch ID, Face ID, a phone or a security key all work. Add one
  in Studio → Settings → Passkeys. Passkeys need HTTPS (or `localhost`). From another device,
  or while the sign-in is on, adding one takes a one-time code, for an admin too. Only a request
  made on the server machine itself gets it: `curl -s http://127.0.0.1:47778/api/v1/auth/passkey/setup-code`.
  In Docker, ask inside the container:
  `docker exec "$ARRA_CONTAINER" bun -e "console.log(await (await fetch('http://127.0.0.1:47778/api/v1/auth/passkey/setup-code')).text())"`.
  Removing one takes the master token (`ORACLE_MCP_HTTP_TOKEN`).

## What ships

| Area | What it gives you |
| --- | --- |
| Docker HTTP image | Long-running local server on port `47778` with SQLite data in `/data`. |
| `arra mine` | First ingestion path for folders of `.md`, `.mdx`, and `.txt` notes. |
| Simple Mode UI | Browser entry point at `/simple` for health, save, and search. |
| HTTP API | `/api/v1/search`, `/api/v1/ask`, `/api/v1/learn`, vector status, plugins, menu, and MCP tool discovery. |
| MCP server | Stdio tool server for Claude, Codex, Docker MCP Toolkit, and agent fleets. |
| Memory contracts | Confidence-ranked retrieval (best chunk per file, Thai-aware keyword search), reversible supersede history, provenance, and tenant-scoped reads/writes. |
| Hub | Share part of a vault with other machines: invite code, node token, revoke; grouped search, graph, and vault history. |
| Passkeys | Sign in with Touch ID, Face ID, a phone, or a key at `/api/auth/passkey/*`. |
| Plugins | Unified manifests for CLI commands, API/menu rows, MCP tools, sidecars, exports, and lifecycle hooks. |
| Edge/frontends | Cloudflare Worker shapes, Vercel Studio proxy, React/Tauri Studio, and canvas surfaces. |

## Architecture at a glance

```text
Notes / agents / browsers / MCP clients
        │
        ├── Docker HTTP: ghcr.io/...:http on :47778
        ├── Docker stdio MCP: ghcr.io/...:stdio
        ├── CLI: arra mine/search/learn/export
        └── Studio and Simple Mode UI
                  │
        Elysia routes + MCP tools + plugin registry
                  │
        SQLite + FTS + optional vector stores + local vault files
```

The design goal is one memory core with thin adapters. CLI, HTTP, MCP, plugins, canvas, and
web/desktop surfaces reuse shared contracts instead of duplicating business logic. More in
[architecture.md](./architecture.md).

## Source development path

Use a local checkout only when editing Arra Oracle itself:

```bash
git clone https://github.com/Soul-Brews-Studio/arra-oracle-v3.git
cd arra-oracle-v3
bun install
bunx tsc --noEmit
bun run server
```

Then open `http://localhost:47778/simple` or call
`http://localhost:47778/api/v1/search?q=oracle&mode=fts`.

Useful checks before a PR:

```bash
bunx tsc --noEmit
bun test --isolate tests/http/<cluster>/
bun test --isolate tests/docs/
```

Always pass `--isolate`: one test's `mock.module()` otherwise leaks into its neighbours.
`bun test <path>` filters by substring rather than by path. Work targets `alpha`; never push or
merge directly to `main`. Keep source, test, and docs files at or below 250 lines. See
[LOCAL-DEV.md](./LOCAL-DEV.md) and [CONTRIBUTING.md](./CONTRIBUTING.md).
