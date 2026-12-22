# Memory tiers — spec

Every document in `oracle_documents` lives on one **tier**: a user-editable list of shelves, ordered as a trust
ladder. The list is the setting `memory.tiers`; the tier of a note is written in its own file (`tier:` frontmatter),
so a reindex can never undo a move. Design: Paper file "arra Studio — Plugins", page "Memory tiers · design 2026-12-08"
(T1 ladder, T2 Memory page, T3 tier editor).

## Why it exists

Measured on m5, live DB `~/.arra-oracle-v2/oracle.db`, 2026-12-08:

| `oracle_documents.type` | rows |
|---|---|
| learning | 483,223 |
| retro | 33,005 |
| principle | 7,938 (all of them under `ψ/memory/resonance`) |
| pattern | 25 |
| superseded (`superseded_by` not null) | 0 |
| `oracle_memories` (plugin hot/warm/cold) | 0 |

**Users cannot add or arrange kinds.** `src/indexer/frontmatter.ts:7-9` allowlists six types; a note that says
`type: bible` or `type: dream` silently becomes `learning`. The Memory page has one tab (Learn) for 524k notes, and
Superseded sits in History behind a third tab row. That is why the tier is a first-class column, not a UI filter.

## Non-goals

- **Not the memory-tiers plugin.** Its hot/warm/cold is now called *heat*: a sort inside a tier. No change to it.
- **Not a rewrite of `type`.** `type` keeps its six values; code that filters on it is untouched. `tier` is new.

## Decisions

**Default tiers, in ladder order** — `resonance` (Resonance: who the oracle is, folder `ψ/memory/resonance/**`,
search boost, never fades), `principle` (Principle: rules we live by, written on purpose, folder
`ψ/memory/principles/**`, boost, never fades), `memory` (Memory: what someone asked to be remembered, written by
its tool `oracle_remember`, boost, never fades), `learning` (default: read once or lived many times), `retro`, `dream` (guesses, search
only when asked), `archive` (locked, search hidden). Plus the view **Superseded** (`superseded_by IS NOT NULL`),
which is not a tier: a superseded note keeps its tier. Users add their own tiers in the editor.

**A tier can bring its own tool** (#3432). A tier has an optional `tool`: `{verb, description, said_by?}`. For every
enabled tier with one, the server lists `oracle_<verb>` (group `knowledge`, a write tool): the `oracle_learn` handler
with the tier fixed. Input: `text`, `said_by`, `posted_by?`, `said_at?` (left out: the server fills today's date and the
answer says so; a date with no time stays a date), `room?`, `concepts?`, `project?`, `source?`, `type?`, `fields?`; no
`tier`, and the tool's tier wins over a type's default tier. The answer is `oracle_learn`'s plus the stored `tier`,
`type`, `said_by` and `said_at`. `said_by`
is required unless the tier says `tool.said_by: "optional"`; a name is what the caller sent, not proof of identity.
When the tier is missing or off the call is refused and nothing is written; it never falls back to `learning`. Over the
HTTP proxy the list is read from `GET /api/tiers` and the call runs at `POST /api/tiers/tool/:verb`.

- `verb` matches `^[a-z][a-z0-9_]{1,30}$`, `description` is plain text up to 500 characters. A name a core tool, a plugin
  tool or another tier already has is refused when the list is set; a saved list that has one anyway keeps it, and that
  tool is not listed (one warning). `tool: null` removes it. A member token cannot set `tool`: the list is server-wide.
  The description may not hold invisible characters (controls other than tab and newline, format and private-use
  characters, line separators, blank fillers); this also refuses a joined emoji.
- Over HTTP, `PATCH /api/tiers/:key` and `PUT /api/tiers` need a store admin (master token, `ARRA_ADMIN_LOGINS`, or open
  local mode) to add or change a `tool`, or to switch a disabled tier that has one back on (a member token cannot
  either); edits that leave every tool as it is do not. The generated description names the tier by key, never by label.
- When the served tools change (a tool added, changed or removed, or its tier switched on or off), connected MCP
  clients get `notifications/tools/list_changed`. A client with no open stream misses it and sees the change at its
  next `tools/list`. Over the HTTP proxy only the proxy's own `oracle_tier_set` is noticed.
- Studio: the tier drawer edits `verb`, `description` and `said_by`; the tier row shows `oracle_<verb>`.
- The tool switches: a tier-made tool is off whenever `oracle_learn` is (group `knowledge` included), can be switched
  off by its own name, and `ORACLE_ENABLED_TOOLS` serves it only when named. Its saves count against the
  `POST /api/learn` rate limit.
- The shipped tier `memory` brings **`oracle_remember`**. A server with a saved `memory.tiers` list keeps it: add the
  tier once with `oracle_tier_set` (calling `oracle_remember` answers with the exact arguments when they are needed).
- Tier `memory` is not the content type `memory` (`src/content-types/builtin.ts`): tiers and types are separate lists,
  and a remembered note is type `learning` unless the call names another.

**Five more tiers ship switched off** (Nat, 2026-12-08): `bible` (texts quoted word for word, boost, never fades),
`experience` (lived, happened 3+ times, boost, slow), `religion` (shared philosophy of the oracle family, boost, never
fades), `inbox` (mined or unsorted, `ψ/inbox/**`), `handoff` (notes between sessions, `ψ/inbox/handoff/**`, fades
fast; its glob is more specific, so it wins over inbox when both are on). Listed under "Off — ready, switch on to use"; no tab, not searched, and auto-fill rules skip them. An explicit
`tier: bible` in a file still lands there and waits, hidden, until the tier is switched on.

**Every tier can be switched off** (Nat, 2026-12-08: "handoff should toggle able"). Off = tab hidden, excluded
from search, notes kept. **Superseded and Archive stay and switch too**, but for them the switch only shows or hides
the tab. Superseded cannot be renamed, reordered or deleted; Archive cannot be renamed, deleted, or made searchable.
API: `views: { superseded: { enabled } }` beside `tiers`.

**Superseded is searched as a trace; Archive is out of search** (Nat, 2026-12-08). A hit on a superseded note is
folded into its newest live successor, which carries `chain: [{id, title, source_file, superseded_at, reason}]`
oldest to newest (from `supersede_log` / `superseded_by`). No live end: return the newest note with `live: false`.
`tier=superseded` returns the old notes themselves, each with its chain. Archive appears only for `tier=archive`.
Consequence: a search can show a note you never wrote today, under "replaced 2×": that is the history, not a bug.
Design: Paper artboard T4. Because it is searched, the Superseded tab sits in the first tab row after Dream;
only Archive stays after the divider (Nat, 2026-12-08: "Superseded to above").

**Learning and Experience are one tier** (Nat, 2026-12-08, after Guide / Recipe / Believe / Experience were tried
for the old `pattern`). Old type `pattern` maps to `learning`. "Lived 3+ times" is a sort inside Learning, not a tier.

**Where a note's tier comes from, first match wins** — `tier:` frontmatter (if the key is in the list) → folder rule
of a tier (`from` globs) → old type map (`principle`→principle — but the resonance folder rule runs first, `pattern`→learning, `retro`→retro, rest→learning) →
`learning`. An unknown `tier:` key lands in `learning` and logs one warning. Consequence: renaming a tier's key sends its
notes back to learning — the editor therefore makes the key read-only once created.

**A move writes the file** — `tier: <key>` in the note's frontmatter, then reindexes that one file. A file outside
the oracle's own vault (mined repos, `ψ/learn`) is never edited: its move goes to `ψ/memory/tier-overrides.json`
(`{ source_file: tier }`), read by the indexer as step 0.

**Search** — default excludes tiers that are off or `search: hidden`, and `dream` (`search: ask`) unless the query
names the tier. `boost` tiers multiply the score by 1.25.

## API contract (shared by the backend and the Studio)

- `GET /api/tiers` → `{ tiers: Tier[] }` with `Tier = { key, label, color, order, enabled, search: 'boost'|'normal'|'ask'|'hidden', fade: 'never'|'slow'|'normal'|'fast'|'none', from: string[], locked?: boolean }`
- `PUT /api/tiers` body `{ tiers: Tier[] }` → validated, saved to setting `memory.tiers`
- `GET /api/tiers/counts` → `{ counts: Record<key, number>, superseded: number }`
- `GET /api/tiers/:key/docs?limit&offset&q` → one row per `source_file` (chunks collapsed): `{ docs: [{ id, source_file, title, preview, chunks, created_at, tier }], total }`; `:key = superseded` gives the view
- `POST /api/tiers/move` body `{ source_file, tier }` → `{ ok, wrote: 'frontmatter'|'override', reindexed: number }`
- MCP (Nat: "sort and order in mcp"), all remoteable:
  - `oracle_tiers` → tiers in ladder order with counts (= GET /api/tiers + /counts).
  - `oracle_tier_set` → full replace `{tiers}` or patch one `{key, order?, enabled?, label?, search?, fade?}`; `order`
    moves a tier and renumbers the rest; same validation as PUT.
  - `oracle_tier_move` `{source_file, tier}` (= POST /api/tiers/move).
  - `oracle_tier_docs` `{tier, q?, sort?, limit?, offset?}` (= GET /api/tiers/:key/docs; superseded rows carry `chain`).
  - `oracle_tier_set` with a new key creates a tier; `remove: true` deletes a non-locked one (files untouched).
  - `oracle_tier_resolve` `{dry_run?}` (= POST /api/tiers/resolve): re-sorts existing notes after a tier is switched
    or its `from` changes; returns `moves` per "from→to"; applies to the `tier` column only, files untouched.
  - Parity (Nat: "make sure can control over mcp"): every Studio action has an MCP twin, pinned by
    `tests/tools/tiers-mcp-parity.test.ts` — a tiers route without a tool, or a tool without a route, fails.
  - `oracle_search` gains `tier` (key or array) and `sort`: `relevance` (default, boost applied) | `tier` (ladder
    order, then score) | `newest`. The HTTP search route takes the same `sort`. `oracle_learn` gains `tier`.

## Constraints

- Schema: `tier` text column + index `(tier)` on `oracle_documents`, through `src/db/schema.ts` and a Drizzle
  migration; backfill with one `UPDATE … CASE type` (524k rows). Never raw ALTER.
- `/api/memory/*` belongs to the memory-tiers plugin (`src/catalog/moved.ts:26`); tiers use `/api/tiers`.
- Tests never write the live DB; ≤250 lines per file; `bun test --isolate`.

---
Lenses: /oracle-prism --preset design (User, Maintainer, Breaker, Simplifier, Integrator) · single context · 2026-12-08

**Bible became Resonance** (Nat, 2026-12-08: split into Principle + Resonance, then "remove Principle"). Measured:
all 7,938 `type=principle` rows are resonance files (superseded by the next paragraph).
**Principle is back, after Resonance** (Nat, 2026-12-08). Every live `type=principle` row sits under
`ψ/memory/resonance`, so the folder rule sends all 7,938 to Resonance and Principle starts at 0.

**History dissolves** (Nat, 2026-12-08). Header: Overview · Search · Memory · Plugins · Settings. Superseded and
Evolution become the Memory › Superseded tab (both pages read `/api/supersede` today: one page over one dataset);
Handoff becomes the Handoff tier (off by default; `/handoff` shows the switched-off card until it is on); Traces moves
to Search › Traces. Old URLs redirect. The Memory page keeps everything Learn did: New note (with tier), Edit, and
Archive in place of Soft-delete, with Restore on the Archive tab. Paper: S1 New note, S2 Superseded, S3 Archive,
S4 empty / off / loading, T5 the History map.

## Phase 2 — who can write, revisions, and the chain to the truth (Nat, 2026-12-08)

**Live by default** (Nat: "it should approve by default but human can ask to revise"). An agent note is searchable
the moment it is written. A human can **Ask to revise** any note: the request shows in a Revise tab (with a count),
the agent reads it with `oracle_review {id}` and writes rev+1 with `oracle_review_revise {id, content, note}`.
Old revisions are never deleted.

**The chain** (Nat: "learning or dreaming chain to find the truth"). Every note carries its chain: each revision,
each ask-to-revise with its words, each tier move. It is searched and shown like the Superseded trace, so
Dream → Learning → Resonance reads as the path from a guess to a truth.

**Two switches per tier.** `agents_only` ships ON for Learning and Dream (Nat: "learning ui disabled by default like
dreaming too … create new should be by agent, MCP"), OFF elsewhere: new notes there come only from `oracle_learn`, the
Studio shows "Written by agents · allow New note", and the HTTP create answers 403; humans still list, search, edit, move and
Delete (Nat: "but have list and delete"). Delete is the card button and is a soft delete: the note moves to Archive
and Restore brings it back; nothing is erased. **Moving between tiers is agent-only by default too** (global
`human_move`, default false): the card has no Move button and HTTP move answers 403, except Delete (to archive) and
Restore (back to `previous_tier`); `oracle_tier_move` over MCP always works. `review` ships OFF everywhere (the send-queue gate from `laris-co/send-queue`: agent notes wait unsearched until a human
approves; approval binds to the exact revision; MCP has no approve tool). Paper: S5, and "Who can write" on T3.

## Phase 2 — MCP tools grouped by feature (Nat, 2026-12-08: "mcp should group … list of features")

`TOOL_GROUPS` in `src/config/tool-groups-core.ts` has a junk drawer: `knowledge` holds 18 unrelated tools. Regroup
by feature, matching the Studio: Search, Memory (learn, supersede, research_note, the tier tools), Traces, Sessions,
Vector, Oracle (profile, recap, reflect, verify), Studio admin (menu, plugins, tools, hub, vault, status, stats),
plus one group per plugin from its plugin.json. The old `knowledge` key keeps switching Memory + Vector + Studio
admin so existing configs still work. `oracle_tools` returns the groups with their tools and on/off state; the
Studio MCP page shows the same groups with a switch each (Paper M1). Admin calls stay gated on /mcp (#3157).
