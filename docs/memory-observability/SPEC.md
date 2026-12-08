# Memory observability — spec

Match what search returned with what was then used, per memory tier, from arra's own logs (`search_log`,
`document_access` in `~/.arra-oracle-v2/oracle.db`) plus relic5 session text; then re-sort the live tiers once the
folder rules are right.

## Why it exists

Measured on m5, live DB read-only, 2026-12-08:

| table | rows | what it holds |
|---|---|---|
| `search_log` | 56 (2026-08-20 → today; 43 hybrid, 13 fts) | query, mode, count, ms, top-5 results |
| `document_access` | 872, every row `access_type = search` | a doc was RETURNED by `/api/search` |
| `trace_log` | 1 | discovery journeys |
| notes | 524,191 | across 4 tiers after the draft backfill |

**There is no "used" signal at all.** `document_access` is written only by `src/routes/search/tenant-search.ts:58`
(returned, not opened); `oracle_read` (`src/tools/read.ts`) writes nothing. And 56 searches in ~4 months is far
below real use ⚠️ unverified which callers skip `logSearch` (written from `src/tools/search/handler.ts:181` and
`src/server/handlers.ts:261`). Without both, "returned but never used" cannot be computed — the reason logging
comes before any matching.

## Non-goals

- **Not a cross-encoder reranker.** arra already reranks (`src/search/memory-rerank-config.ts`); measure first.
- **Not an LLM grader yet.** The relic5 "was it quoted" check is a later step, after the cheap join works.

## Decisions

**Log every retrieval, from every door** — MCP, HTTP, Studio — one `search_log` row per call, all result ids
(not top 5). Consequence: `search_log` grows fast; it needs the existing prune rhythm, not a new table.

**"Used" = read after returned, same session/token, within 30 min** — log `oracle_read` / file opens into
`document_access` with `access_type = read`. Consequence: a note used only by its snippet counts as noise; the
relic5 quote check (later) closes that gap.

**Coverage and staleness per tier** — returned/used counts per tier over 30/90 days feed the tier `fade` rule
(the open "Fade" item in docs/memory-tiers/TODO.md).

**Folder rules skip mined copies** — `from` globs never match under `ψ/learn/**`: the re-sort preview moved 21
notes into Resonance and 179 into Dream that are other oracles' files mirrored in `ψ/learn/.../origin`.

**Live re-sort only after that fix, on Nat's go** — preview on a fresh copy first (`/opt/tmp/arra-3110/proof-home2`).

## Constraints

- **Tests never touch the live DB.** The production-DB guard throws `Refusing to open the production database from a test.`
- **POST `/api/tiers/resolve` answers 308 → `/api/v1/tiers/resolve`.** curl needs `-L`.

---
DNA lenses: none (--quick, lead synthesis from this session's measurements) · 2026-12-08
