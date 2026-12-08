# Arra Oracle V3 — local memory and search for your notes

[![CI](https://github.com/Soul-Brews-Studio/arra-oracle-v3/actions/workflows/ci.yml/badge.svg)](https://github.com/Soul-Brews-Studio/arra-oracle-v3/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE) [![Bun](https://img.shields.io/badge/runtime-Bun%201.2%2B-f9f1e1)](https://bun.sh)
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
curl -sfS "${ARRA_URL}/api/v1/search?q=runbook&mode=fts&limit=5"
```

Then open Simple Mode at `http://localhost:47778/simple` (use your `ARRA_PORT` if you changed it).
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

The tool list is in [docs/mcp-tools.md](docs/mcp-tools.md).

## Plugins

Arra is moving to a lightweight core: optional features become plugins that you install only when
you want them (epic [#3128](https://github.com/Soul-Brews-Studio/arra-oracle-v3/issues/3128)).
Plugins are listed in the index repo [Soul-Brews-Studio/arra-plugins](https://github.com/Soul-Brews-Studio/arra-plugins),
and the **Available** tab in Studio installs from it. Start with the
[plugin quickstart](docs/plugin-quickstart.md).

## Source development

```bash
git clone https://github.com/Soul-Brews-Studio/arra-oracle-v3.git
cd arra-oracle-v3
bun install
bun run server        # http://localhost:47778/simple
```

Before a PR: `bunx tsc --noEmit` and `bun test --isolate tests/docs/` (always pass `--isolate`).
Work targets `alpha`; never push or merge to `main`. See [Local development](docs/LOCAL-DEV.md).

## More docs

- [Getting started](docs/getting-started.md): quick start step by step, stop and restart, MCP clients, hub and passkeys, what ships, architecture
- [10-minute Docker quickstart](docs/QUICKSTART-10MIN.md) · [Docker MCP Toolkit](docs/DOCKER-MCP-TOOLKIT.md)
- [HTTP API reference](docs/API-REFERENCE-INDEX.md) · [Plugin quickstart](docs/plugin-quickstart.md)
- [Vault + hub](docs/vault-hub.md) · [Graph and ontology](docs/arra-graph-ontology.md)
- [DigitalOcean Docker deploy](docs/DEPLOY-DIGITALOCEAN.md) · [Vercel Studio deploy](docs/deploy-vercel.md)
- [Local development](docs/LOCAL-DEV.md) · [Docs index](docs/README.md) · [Changelog](CHANGELOG.md)

## License

MIT. See [LICENSE](LICENSE).

## Acknowledgments

Inspired by [claude-mem](https://github.com/thedotmack/claude-mem) by Alex Newman: process
manager patterns, worker service architecture, and hook system concepts.
