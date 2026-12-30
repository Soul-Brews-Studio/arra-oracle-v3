# MCP Tools Reference

arra-oracle-v3 exposes 25 MCP tools across configurable groups, Oracle profiles, bridge tools, and standalone tools.
An arra of your own (`arra mcp ~/arra`) gives an agent four others: `ask`, `remember`, `forget` and `read`. See [OWN-ARRA.md](./OWN-ARRA.md#for-an-agent).

## Tool Groups

Groups can be enabled/disabled via `arra.config.json` (repo-local) or `~/.arra-oracle-v2/config.json` (global).

**Precedence — FIRST MATCH WINS, tiers are never merged.** The loader takes the
first file below that carries a tool-config key (`tools`, `plugins`,
`disabled_tools`, `enabled_tools` or `mcp`) and ignores the rest entirely:

1. `<repo root>/arra.config.json`
2. `<repo root>/plugins.json` (plugin manifest only)
3. `$ORACLE_DATA_DIR/config.json` (default `~/.arra-oracle-v2/config.json`)
4. `$ORACLE_DATA_DIR/plugins.json` (plugin manifest only)

A repo-root file therefore shadows your global config completely — it does not
add to it. `GET /api/v1/settings/tools` reports the winning file as
`config_path`, which is also the file `PUT` writes.

Environment variables are applied on top of whichever file wins:
`ORACLE_ENABLED_TOOLS` is a strict allow-list, `ORACLE_DISABLED_TOOLS` is
subtractive, and the block list wins where both name the same tool.

> **`mcp` is a live kill-switch, not a tool filter.** Setting `"mcp": false`
> removes the Streamable HTTP `/mcp` endpoint entirely —
> `src/routes/mcp/streamable.ts:30` reads it (`loadToolGroupConfig(repoRoot).mcp !== false`).
> Verified: `{"mcp": true}` → `POST /mcp` returns 401 (auth challenge, endpoint live);
> `{"mcp": false}` → 404 (endpoint gone). It does not filter individual tools —
> use `disabled_tools` for that.

```json
{
  "tools": {
    "search": true,
    "knowledge": true,
    "session": true,
    "oracle": true,
    "trace": true,
    "standalone": true
  }
}
```

## Search (5 tools)

| Tool | Description |
|------|-------------|
| `oracle_search` | Hybrid search (FTS5 keywords + vector similarity). Supports `asOf` valid-time lookup. |
| `oracle_search_chain` | Multi-hop search that follows citations across documents. |
| `oracle_read` | Read full content of a document by file path or document ID. |
| `oracle_list` | Browse all documents without searching. Supports type/date/asOf filters and pagination. |
| `oracle_concepts` | List all concept tags with document counts. Discover topic coverage. |

`oracle_ask` (grounded ask over memory/search: `answer`, `citations`, `citationIndexes`, `warnings`, `noEvidence`, `sources`, optional `asOf`) is the `ask` plugin's tool, group `search` ([arra-ask](https://github.com/Soul-Brews-Studio/arra-ask)); it is listed when the plugin is installed and not served over Streamable HTTP.

## Knowledge (4 tools)

| Tool | Description |
|------|-------------|
| `oracle_learn` | Add a new pattern/learning. Creates markdown in `ψ/memory/learnings/` and indexes to SQLite + vectors. |
| `oracle_stats` | Knowledge base statistics: doc counts by type, indexing status, vector DB health. |
| `oracle_supersede` | Mark old doc as superseded by newer one. "Nothing is Deleted" — old preserved, just marked. |
| `oracle_research_note` | Store a Thor Stormforge research/dev artifact as searchable learning memory. |

## Tier-made tools

A memory tier can bring its own tool: `tool: {verb, description}` on the tier gives `oracle_<verb>`, which saves a note
into that tier (the `oracle_learn` writer, tier fixed). The default example is **`oracle_remember`** ("remember this" /
"จำไว้"), from tier `memory`; `oracle_learn` stays for patterns and lessons from work. These tools are not part of the
built-in count. Input: `text`, `said_by` (required unless the tier says optional), `posted_by?`, `said_at?`, `room?`,
`concepts?`, `project?`, `source?`, `type?` and `fields?` (as `oracle_learn` takes them; the tool's tier wins over the
type's default tier). A date-only `said_at` stays a date. The answer echoes `tier`, `type`, `said_by`, `said_at`. `said_by` is what the caller said, not proof of identity. They are write tools in
group `knowledge`. Rules: [memory-tiers/SPEC.md](./memory-tiers/SPEC.md). Tier `memory` and content type `memory` are
separate lists. Only an admin can add or change a tier's `tool`, or switch a disabled tier that has one back on.
Connected clients get `notifications/tools/list_changed` when these tools change (see the SPEC for the limits). A tier-made tool is off whenever `oracle_learn` is,
can also be switched off by its own name, and `ORACLE_ENABLED_TOOLS` must name it to serve it.

## Session (2 tools)

| Tool | Description |
|------|-------------|
| `oracle_handoff` | Write session context to `ψ/inbox/` for future sessions. |
| `oracle_inbox` | List pending handoff files, sorted newest-first with previews. |

## Sessions (plugin: 4 tools, not built in)

`oracle_session_list`, `oracle_session_get`, `oracle_session_search` and `oracle_session_summarize` come from the `sessions` plugin
([arra-sessions](https://github.com/Soul-Brews-Studio/arra-sessions)); they are listed when it is installed and are not in the count
above. They keep the `session` group, so a `disabled_tools` or `enabled_tools` naming them still applies. Over Streamable HTTP (`/mcp`)
plugin tools are not served, so that endpoint no longer lists them; the stdio server does, and the Cloudflare worker still registers
them (see below). Without the plugin a call answers `Tool "oracle_session_list" moved to plugin "sessions" ... which is not installed`.

## Forum (plugin: 4 tools, not built in)

`oracle_thread`, `oracle_threads`, `oracle_thread_read` and `oracle_thread_update` come from the `forum` plugin
([arra-forum](https://github.com/Soul-Brews-Studio/arra-forum)); they are listed when it is installed and are not in the
count above. They have no group switch: turn one off by name in `disabled_tools` (`ORACLE_DISABLED_TOOLS` ignores a name
core does not know). Over Streamable HTTP (`/mcp`) plugin tools are not served, so remote MCP does not list them. Without
the plugin a call answers `Tool "oracle_thread" moved to plugin "forum" ... which is not installed`.

## Oracle (2 tools)

| Tool | Description |
|------|-------------|
| `oracle_recap` | Cheap recap of identity, projects, and recent top memories for session warmup. |
| `oracle_profile` | List/read code-backed Oracle profiles such as Thor Oracle / Stormforge. |

## Trace (7 tools)

| Tool | Description |
|------|-------------|
| `oracle_trace` | Log a trace session with dig points (files, commits, issues). |
| `oracle_trace_list` | List recent traces with optional filters. |
| `oracle_trace_get` | Get full trace details including all dig points. |
| `oracle_trace_link` | Link two traces as a chain (prev → next). Bidirectional. |
| `oracle_trace_unlink` | Remove a link between traces in specified direction. |
| `oracle_trace_chain` | Get full linked chain for a trace. |
| `oracle_trace_distill` | Distill a trace into a Thor/Stormforge awakening and optionally promote it to learning memory. |

## Standalone (2 tools)

| Tool | Description |
|------|-------------|
| `oracle_reflect` | Get a random principle or learning for reflection. |
| `oracle_verify` | Verify integrity: compare `ψ/` files on disk vs DB index. Detect missing/orphaned docs. For the owner: a member token has no such tool. |

## Guide + bridge (3 tools)

| Tool | Description |
|------|-------------|
| `____IMPORTANT` | Meta-documentation tool — workflow guide shown in tool list. |
| `oracle_mcp_list_tools` | List tools exposed by configured external MCP servers. |
| `oracle_mcp_call` | Call a tool exposed by a configured external MCP server. |

The two bridge tools belong to no group **on purpose** (`ALWAYS_ON_TOOLS` in
`src/config/tool-groups-core.ts`): a config that turns every group off must still
be able to reach a remote Oracle. This is a default, not a lock — name them in
`disabled_tools` or `ORACLE_DISABLED_TOOLS` to switch them off.

## Consolidation governance decision

Memory consolidation review stays HTTP-first for now: use
`GET /api/v1/memory/consolidation/pending` or `/suggestions` (the plugin `memory-tiers`), then approve or
reject via the HTTP endpoints only after an explicit human decision. MCP does
not expose approve/reject tools yet because those actions must carry an audited
actor (`x-oracle-actor`, `x-actor`, `x-user`, or `x-user-id`) plus a reason.
Any future MCP consolidation approval tool must require `actor` in its schema;
background or anonymous auto-approval is not allowed.

## Read-Only Mode

When `ORACLE_READ_ONLY=true` or `--read-only`, write tools are disabled:
- `oracle_learn`, every tier-made tool (`oracle_remember`), `oracle_research_note`, `oracle_trace`, `oracle_trace_distill`, `oracle_supersede`, `oracle_handoff`, `oracle_mcp_call`

## Installation

```bash
# Install globally
bun install -g arra-oracle-v3

# Or run from source
bun install
bun src/index.ts
```

### Claude Code MCP config (`~/.claude.json`)

```json
{
  "mcpServers": {
    "arra-oracle": {
      "command": "bun",
      "args": ["~/.bun/install/global/node_modules/arra-oracle-v3/src/index.ts"],
      "env": {}
    }
  }
}
```

### Minimal (MCP only, no indexer)

The MCP server works without the indexer. Indexing is a separate concern:
- MCP server: `bun src/index.ts` (reads from SQLite + vectors)
- HTTP server: `bun src/server.ts` (REST API + dashboard)
- Indexer: `bun src/scripts/index-model.ts <model>` (populates DB, run separately)

The MCP server only needs the SQLite database and vector store files. It does not need Ollama running unless you trigger a write tool (`oracle_learn`) that embeds new content.
