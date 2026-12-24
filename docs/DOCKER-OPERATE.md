# Run the Docker image: network, data, tokens, backup

For the first run, use the README quick start. This page is for the person who keeps the container
running. Every claim below was read from the code on `delta` (file named in brackets); nothing here
was run in Docker. The list of what still needs a real Docker run is at the end.

## Images

[`.github/workflows/docker-publish.yml`] builds on a push to **`alpha`** (paths: `Dockerfile`, `.dockerignore`,
`deploy/docker/**`, `package.json`, `bun.lock`, `bin/`, `cli/`, `src/`, and the workflow file itself) and on manual dispatch. Automatic builds
come only from pushes to `alpha`; a manual run publishes the same tags from whichever ref it is run on
(the tags do not depend on the ref). It publishes no version tag and no `:latest`.

| Tag | Dockerfile target | What it is |
| --- | --- | --- |
| `ghcr.io/soul-brews-studio/arra-oracle-v3:http`, `:http-alpha` | `http-server` | HTTP API on port `47778` (default target) |
| `ghcr.io/soul-brews-studio/arra-oracle-v3:stdio`, `:stdio-alpha` | `mcp-stdio` | stdio MCP server, `CMD bun dist/index.js` |

A change that is only on `delta` is not in these images until it reaches `alpha`. The Dockerfile also
has a `test` target (`bun test --isolate && tsc --noEmit`). The image holds `dist/` and `dist-cli/` only.

## Network: the container listens on all interfaces

The server binds `127.0.0.1` unless `ORACLE_HOST` says otherwise [`src/server-host.ts`]. The
`http-server` target sets `ORACLE_HOST=0.0.0.0` (with `ORACLE_PORT=47778`, `PORT=47778`), so
`-p 47778:47778` reaches it. The `mcp-stdio` target does not set it; it has no port.

`ORACLE_HOST=0.0.0.0` is only the container side. `-p 47778:47778` also publishes on every host
interface, and the API has no login unless a token is set (below). On a laptop, or any host that is not
behind a firewall, publish on loopback:

```bash
docker run --rm -d --name arra-oracle -p 127.0.0.1:47778:47778 \
  -v arra-oracle-data:/data ghcr.io/soul-brews-studio/arra-oracle-v3:http
```

`deploy/docker/docker-compose.prod.yml` already does this (`ARRA_HTTP_BIND`, default `127.0.0.1`).
`deploy/docker/docker-compose.yml` publishes `47778:47778` on all interfaces and sets
`ORACLE_EMBEDDER=none`.

## Data: `/data` is the home

The `production` stage sets `HOME=/data`, `ORACLE_DATA_DIR=/data`, `ORACLE_DB_PATH=/data/oracle.db`,
`ORACLE_LOG_TARGET=stderr`, runs as user `bun`, and declares `VOLUME /data`. The resolver
[`src/config/data-dir.ts`] returns `ORACLE_DATA_DIR` when set, otherwise `~/.arra-oracle-v2` (it never
looks for `~/.arra-oracle-v3`). In the image that is `/data`: database, config, vectors and the `ψ/`
folder live in the volume. Without `-v ...:/data` Docker makes an anonymous volume, which is easy to lose.

## Tokens and operator variables

Every name below is read in `src/` (file in brackets). Never put a real value in a file you commit; pass
it with `-e NAME` from your shell or `--env-file`.

| Variable | Effect |
| --- | --- |
| `ARRA_API_TOKEN` | When set, every `/api/*` path except `/api/health`, `/api/docs` and `/api/connect` needs `Authorization: Bearer <token>` [`server/api-token-auth.ts`]. It is the master token only when `ORACLE_MCP_HTTP_TOKEN` is unset; if both are set, either opens `/api/*` and admin routes want the `ORACLE_MCP_HTTP_TOKEN` value [`mcp/http-auth.ts`, `middleware/all-spaces.ts`]. |
| `ORACLE_MCP_HTTP_TOKEN` | Bearer token for the MCP HTTP endpoint; it is read first, `ARRA_API_TOKEN` second [`mcp/http-auth.ts`]. It is a master token too. |
| `ARRA_ADMIN_LOGINS` | Comma list of Tailscale logins that count as admin [`connect/identity.ts`]. Admin routes (vector config, index runs, store export, Connect admin) need the master token or one of these logins [`server/store-admin.ts`]. |
| `ORACLE_TENANT_TOKENS` | One token per space: `space=token,other=token`, or a JSON object [`middleware/tenant.ts`]. |
| `ORACLE_PRIVATE_SPACES` | Comma list of space ids that are keyword-only, never listed, never in an all-spaces read, and refused unless `ORACLE_TENANT_TOKENS` has an entry for that space itself. `default` and `*` can never be private [`middleware/private-spaces.ts`]. |
| `VECTOR_HOST` | Where the vector sidecar listens; default `127.0.0.1`, it has no login [`vector/sidecar-host.ts`]. Set `0.0.0.0` only on a private network. |
| `ORACLE_INDEX_LEARN_CLONES`, `ORACLE_INDEX_FOLLOW_LINKS_OUT`, `ORACLE_INDEX_FAMILY` | Set `1` to let the indexer read clones under `ψ/learn/<org>/<repo>/origin`, follow symlinks that leave the vault, or walk `family/` directories [`indexer/walk-markdown.ts`]. All off by default. |

With no token configured the server is open: that is the local default, and a container on a public
address needs `ARRA_API_TOKEN` or a firewall. Admin routes on an open server answer only a loopback
caller [`server/store-admin.ts`]. In Docker that means nobody from the host: a request through `-p`
arrives from the Docker bridge or VM gateway, not `127.0.0.1` (the server stamps the socket peer in
`x-arra-peer-ip`), so an open container refuses vector config, index runs and store export from the host. A caller inside the
container (`docker exec`) is loopback and passes.
To administer a container, set `ARRA_API_TOKEN` or `ORACLE_MCP_HTTP_TOKEN` and send it as the bearer.

## What the container can read

Reads by path (`GET /api/file`, `GET /api/read`, the `oracle_read` tool) are confined to notes (`server/readable-path.ts`). Inside the data dir only `<dataDir>/ψ` is readable.
State and secret names (`*.db`, `mcp-http-token*` and `*-token`, `*-token.txt|json|key`, `.env*`, `*.pem`...), `.git`, `~/.ssh` and `..` paths are
refused. The path needs a `ψ` segment or must be an indexed document's `source_file`.
A link is judged by the place it leads to, read as the kernel reads it, and that place is what is opened. A read by path serves it when it lies in the notes root
or below the ghq root (`GHQ_ROOT`, else what `ghq root` says), `GET /api/file` also in the connected vault; the `ψ` of one of them may itself be a link.
The inbox (`GET /api/inbox`, `oracle_inbox`) shows the plain files of its own folder: a link in that folder, or on the way to it below `ψ`, is not opened, and
`GET /api/health` says how many entries were left out (`inbox.notListed`). A hand-off folder that is reached through a link below `ψ` shows an empty inbox: the
`ψ` itself may be a link, a folder below it not.

`arra mine <dir>` is not a read by path. The CLI walks the folder itself (`.md`, `.mdx`, `.txt`; dot
entries skipped except `.notes`) [`indexer/mine.ts`], so the read-only notes mount in the quick start still works. It
stores each file under the virtual `source_file` `mine/<folder>/<relative path>`, and that name is not a
file in the container: read a mined note through search or `GET /api/doc/:id`, not by path. Mine writes
into the `default` space (the CLI runs outside a request, so there is no tenant header).

## Embedder

With no `ORACLE_EMBEDDER` (or `ORACLE_EMBEDDING_PROVIDER`, `ORACLE_EMBEDDER_BACKEND`, `EMBEDDER_TYPE`)
the provider resolves to `ollama` as an unconfigured default [`vector/embedder-config.ts`], and the
default vector config registers collections keyed `bge-m3`, `nomic` and `qwen3` (models `bge-m3`, `nomic-embed-text`, `qwen3-embedding`), all through Ollama
[`vector/config.ts`]. The image holds no model and no Ollama: inside a container `localhost:11434` is the
container, so point `OLLAMA_BASE_URL` at the host (for Docker Desktop `http://host.docker.internal:11434`).
When the embedder is unreachable, search falls back to FTS keywords and says so. To skip it, set
`ORACLE_EMBEDDER=none`, as `docker-compose.yml` does.

The `gemma-ane` collection is an Apple Neural Engine model that runs only on a Mac host; it is not in the image
and a Linux container cannot run it.

## Back up and move the volume

`data export` copies the data dir read only (databases with `VACUUM INTO`, a SHA-256 manifest);
`data import` verifies the manifest, copies into `<to>.partial`, runs `integrity_check` and row counts, then
renames. Import refuses a non-empty target, and it does not edit your run command: you restart the
server yourself [`cli/commands/data-export.ts`, `data-import.ts`]. By default the export leaves out the
top-level `ψ/` and `all-vaults/` folders [`cli/data/plan.ts`]. In the image `ψ/` lives in `/data`, and
`oracle_learn` writes its markdown files there (`ψ/memory/learnings`), so a backup meant to carry your notes
needs `--include-vaults`. Use a host folder for the export, and
stop the server first so no write is in flight:

```bash
docker stop arra-oracle
mkdir -p backup
docker run --rm -v arra-oracle-data:/data -v "$PWD/backup:/backup" \
  ghcr.io/soul-brews-studio/arra-oracle-v3:http \
  bun dist-cli/index.js data export /backup/arra-export --include-vaults --dry-run   # then again without --dry-run
```

Flags: `--no-secrets` leaves out secret files, `--include-vaults` adds `ψ/` and `all-vaults/` (off by default), `--from <dir>` picks
another source (default: the resolved data dir, `/data`).

To restore on another machine, import into a host folder that does not exist yet, then mount it as `/data`:

```bash
docker run --rm -v "$PWD/backup:/backup:ro" -v "$PWD/restore:/restore" \
  ghcr.io/soul-brews-studio/arra-oracle-v3:http \
  bun dist-cli/index.js data import /backup/arra-export --to /restore/data
docker run --rm -d --name arra-oracle -p 127.0.0.1:47778:47778 \
  -v "$PWD/restore/data:/data" ghcr.io/soul-brews-studio/arra-oracle-v3:http
```

Do not point `--to` at `/data` itself: import refuses it because `/data` is the live data dir
(`ORACLE_DATA_DIR=/data`) [`cli/data/import-checks.ts`]. For a plain copy of a volume,
`data export` is the route this repo ships; copying `oracle.db` by hand while the server runs can miss the
WAL file.

## Not confirmed without running Docker

- Whether the `bun` user (uid 1000 in `oven/bun`) can write to a host folder mounted at `/backup` or
  `/restore` on Linux; on Docker Desktop it usually can. If not, `chown` the folder or add `--user`.
- That `data export` finds `/data` and `vacuumInto` works on a live volume with a stopped container.
- That the published `:http` and `:stdio` images are current with `alpha` (read the workflow, not the registry).
- That the `ask` plugin installs in the image: a plugin install runs `git clone` [`catalog/install-fs.ts`]
  and the runtime image (`oven/bun:1-slim`) installs no `git`, so it most likely fails there.
- That the host reaches an open container's admin routes (it should not, see above) and that a
  user-defined network with the container name resolves between the two containers.
- That `HEALTHCHECK` reports healthy.
- Whether `host.docker.internal` resolves, and whether on Docker Desktop it reaches a `127.0.0.1`-only publish
  (Linux: it does not).
- Whether a Docker MCP Gateway-launched stdio container can join a user network (the catalog has no network field).
