# Arra Oracle V3 — local memory and search for your notes

[![CI](https://github.com/Soul-Brews-Studio/arra-oracle-v3/actions/workflows/ci.yml/badge.svg)](https://github.com/Soul-Brews-Studio/arra-oracle-v3/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE) [![Bun](https://img.shields.io/badge/runtime-Bun%201.2%2B-f9f1e1)](https://bun.sh)

Arra remembers what you tell it and finds it when you ask. Install it (it needs [Bun](https://bun.sh) 1.2 or newer), give it a folder of notes, and ask:

```bash
bun add -g github:Soul-Brews-Studio/arra-oracle-v3#delta
arra ~/notes
arra "where is the spare key"
arra remember "The well is dry."
```

- `arra ~/notes` reads your notes (`.md`, `.txt`). Nothing in that folder is changed.
- A question gets the words of the note that says it, with its file and its day, or "I found no note about that."
- `arra remember` keeps something, as a small file in `~/arra`.

**This needs no server:** nothing is started, and nothing goes on running. `arra help` shows the other words. [An arra of your own](docs/OWN-ARRA.md) says how
it works, how to give the same memory to Claude Code, and how to take it away again.

The rest of this page is about the server: for a browser, for several people, spaces and machines.

## The server

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Soul-Brews-Studio/arra-oracle-v3)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FSoul-Brews-Studio%2Farra-oracle-v3&env=ORACLE_URL&envDescription=Oracle%20HTTP%20API%20base%20URL%20for%20the%20Studio%20API%20proxy&envLink=https%3A%2F%2Fgithub.com%2FSoul-Brews-Studio%2Farra-oracle-v3%2Fblob%2Falpha%2Fdocs%2Fdeploy-vercel.md%23environment-variables&project-name=arra-oracle-studio&repository-name=arra-oracle-studio) — [Vercel quickstart](docs/deploy-vercel.md)

Arra Oracle is the Oracle family's local memory and search layer. It keeps your notes in
SQLite and serves them to people and agents:

- **Search** your notes with FTS (and optional vectors), or ask a question and get an answer with citations.
- **Mine** a folder of `.md`, `.mdx` and `.txt` notes with one command (`arra mine`).
- **One memory, many doors:** HTTP API, MCP server, the `arra` CLI, and the Studio and Simple Mode UI.
- **Share** part of a vault with other machines through a hub, and sign in with passkeys.
- **Extend** it with plugins.

## Quick start

You need Docker and `curl`. This starts the server, mines `~/notes`, and runs a first search.
The image is `ghcr.io/soul-brews-studio/arra-oracle-v3:http`, and your data lives in a Docker volume.

```bash
export ARRA_PORT="${ARRA_PORT:-47778}"
export ARRA_URL="http://127.0.0.1:${ARRA_PORT}"
export ARRA_CONTAINER="${ARRA_CONTAINER:-arra-oracle}"
export ARRA_VOLUME="${ARRA_VOLUME:-arra-oracle-data}"
export ARRA_NOTES_DIR="${ARRA_NOTES_DIR:-$HOME/notes}"

mkdir -p "$ARRA_NOTES_DIR"
docker volume create "$ARRA_VOLUME" >/dev/null

docker run --rm -d --name "$ARRA_CONTAINER" \
  -p "${ARRA_PORT}:47778" \
  -v "${ARRA_VOLUME}:/data" \
  -v "${ARRA_NOTES_DIR}:${ARRA_NOTES_DIR}:ro" \
  ghcr.io/soul-brews-studio/arra-oracle-v3:http

until curl -sf "${ARRA_URL}/api/health" >/dev/null; do sleep 1; done
echo "Arra Oracle is ready: ${ARRA_URL}"

arra() { docker exec "$ARRA_CONTAINER" bun dist-cli/index.js "$@"; }
arra mine ~/notes
curl -sfS "${ARRA_URL}/api/v1/search?q=runbook&mode=fts&limit=5"   # with ARRA_API_TOKEN set, add -H "Authorization: Bearer <token>"
```

Then open Simple Mode at `http://localhost:47778/simple` (use your `ARRA_PORT` if you changed it).
The image sets `ORACLE_HOST=0.0.0.0` (a source run binds `127.0.0.1`), and `-p` publishes the port on every
host interface with no login by default: use `-p 127.0.0.1:47778:47778` on a laptop, or set `ARRA_API_TOKEN`.
Data is `HOME=/data` in the volume. The `:http` and `:stdio` tags are built automatically from pushes to `alpha`; a manual workflow run (`workflow_dispatch`) publishes the same tags from whatever ref it runs on; there is no `:latest`.
Network, tokens, ψ-only reads, embedder and backup: [Run the Docker image](docs/DOCKER-OPERATE.md).
`arra mine` is safe to re-run: unchanged files are skipped. Port busy, other notes folder, stop and
restart, grounded answers with `/api/v1/ask`: see [Getting started](docs/getting-started.md).

## MCP clients

Add the stdio image to Claude Code, sharing the same volume as the HTTP server:

```bash
claude mcp add arra-oracle -- docker run --rm -i \
  -e ORACLE_LOG_TARGET=stderr \
  -v "${ARRA_VOLUME:-arra-oracle-data}:/data" \
  ghcr.io/soul-brews-studio/arra-oracle-v3:stdio
```

The stdio image opens `/data/oracle.db` itself (embedded mode) and listens on no port. Two processes on one
volume means two writers on one SQLite file: with the HTTP server running, route through it: put both containers on one network
(`docker network create arra-net`, run the HTTP container with `--network arra-net --name arra-http`) and add
`--network arra-net -e ORACLE_API=http://arra-http:47778` (plus `-e ARRA_API_TOKEN` with the server's token, if it has one).
`host.docker.internal` depends on the platform: on Linux it needs `--add-host` and points at the bridge, so a `127.0.0.1`-only publish is not reachable through it; Docker Desktop may behave differently (unconfirmed).
The tool list is in [docs/mcp-tools.md](docs/mcp-tools.md).

## Studio

- Studio has two modes. **Oracle** opens on the Feed, with a search box on top. **Advanced** opens on
  a home page with a search box, totals and Activity. One switch in the header changes mode
  (or press the arrow keys ↑ ↑ ↓ ↓).
- The arrow keys ← → ← → switch the sidebar and the top bar.
- The old Summary page is now under System, at `/system/summary`.
- Under Everything the home totals add up every space.

## Spaces

A space holds the notes of one oracle or one org. Send `X-Oracle-Tenant: <space>` with a request to
read and write in that space. Without the header you are in the `default` space. Spaces do not see
each other's documents.

- **Everything** is the space `*`: `X-Oracle-Tenant: *` reads every space at once. It is read only.
- These reads work across spaces: `GET /api/search`, `GET /api/list` and `GET /api/doc/:id`. Any other
  route, and any write, answers `400` under `*`.
- Search by meaning (vector and hybrid modes) works inside a named space. If the embedder is not
  available you get keyword results and a warning.
- A token that belongs to one space cannot read `*`. If `ORACLE_TENANT_TOKENS` is set, you need the
  server's master token or a token that every space accepts.
- Feed tabs in Studio come from the content types in `~/.arra-oracle-v2/content-types/*.json`. A type
  can carry `feed: { tab, all, order, label }` to get its own tab or stay out of All.
  `GET /api/list?type=feed` lists the types that belong in All, and `exclude_type=a,b` drops types.

## What the indexer reads

The indexer reads a vault's own knowledge, under its `ψ` folder. It skips three things by default:

- Clones under `ψ/learn/<org>/<repo>/origin`. Set `ORACLE_INDEX_LEARN_CLONES=1` to read them.
- Symlinks that lead out of the vault. Set `ORACLE_INDEX_FOLLOW_LINKS_OUT=1` to follow them.
- A `family/` directory (other oracles' copies) under `ψ`, `ψ/learn` or `ψ/memory`. Set `ORACLE_INDEX_FAMILY=1` to walk it.

On one real machine the scanner found 460 vaults with 93,211 notes of their own. The index held
484,489 documents for them, and 382,741 (79%) came from clones. To see this on your machine, before
you index anything:

```bash
bun src/indexer/vault-scan-cli.ts --root ~/Code [--json] [--progress]
```

It opens the database read only. The server answers the same question at `GET /api/indexer/vaults`.

## Plugins

Arra has a light core. Optional features are plugins that you install when you want them
(epic [#3128](https://github.com/Soul-Brews-Studio/arra-oracle-v3/issues/3128)).
Plugins are listed in the index repo [Soul-Brews-Studio/arra-plugins](https://github.com/Soul-Brews-Studio/arra-plugins),
and the **Available** tab in Studio installs from it. Start with the
[plugin quickstart](docs/plugin-quickstart.md).

- A plugin can bring pages, menu entries, API routes and MCP tools.
- Its page in Studio lists the MCP tools and API routes it added.
- A plugin can store its own documents with `host.documents.put` (SDK 0.2.9), with a type of its own.
  The library plugin does this: its books are documents of type `book` in the `library` space.
- Memory is split into the plugins `tiers`, `traces` and `knowledge-feed`. A saved `knowledge` switch
  still applies to all three. The server half stays in `knowledge`.

## Source development

```bash
git clone https://github.com/Soul-Brews-Studio/arra-oracle-v3.git
cd arra-oracle-v3
bun install
bun run server        # http://localhost:47778/simple
```

Before a PR: `bunx tsc --noEmit` and `bun test --isolate tests/docs/` (always pass `--isolate`).
Work targets `alpha` (or `delta` when the maintainer says so); never push or merge to `main`. See [Local development](docs/LOCAL-DEV.md).

## More docs

- [An arra of your own](docs/OWN-ARRA.md): notes on one machine without a server, for a person and for an agent
- [Getting started](docs/getting-started.md): quick start step by step, stop and restart, MCP clients, hub and passkeys, what ships, architecture
- [10-minute Docker quickstart](docs/QUICKSTART-10MIN.md) · [Run the Docker image](docs/DOCKER-OPERATE.md) · [Docker MCP Toolkit](docs/DOCKER-MCP-TOOLKIT.md)
- [HTTP API reference](docs/API-REFERENCE-INDEX.md) · [Plugin quickstart](docs/plugin-quickstart.md)
- [Vault + hub](docs/vault-hub.md) · [Graph and ontology](docs/arra-graph-ontology.md)
- [DigitalOcean Docker deploy](docs/DEPLOY-DIGITALOCEAN.md) · [Vercel Studio deploy](docs/deploy-vercel.md)
- [Local development](docs/LOCAL-DEV.md) · [Docs index](docs/README.md) · [Changelog](CHANGELOG.md)

## License

MIT. See [LICENSE](LICENSE).

## Acknowledgments

Inspired by [claude-mem](https://github.com/thedotmack/claude-mem) by Alex Newman: process
manager patterns, worker service architecture, and hook system concepts.
