# Memory federation — spec (phase 3, not built)

Shared memory on a hub plus personal memory on each device, joined two ways: the tailnet hub (default) and an
optional P2P plugin for devices that cannot be on the tailnet.

## Why it exists

Measured on m5, 2026-12-08:

| fact | value |
|---|---|
| live DB notes / tenants | 524,191 notes, 1 tenant (`tenant_id` on every row) |
| prior design | Athena 2026-11-24, `athena-oracle/ψ/writing/2026-11-24_arra-shared-memory-federation.md` (on white), never filed |
| prior P2P builds | DustBoy PhD CF Worker + D1 signalling (2026-06, verified), maw-p2p FleetPad (2026-07), gods-eye DO-per-room (2026-10) |
| Bun WebRTC (werift 0.x, Bun 1.4.5) | data channel opened, message in 1,289 ms, offer SDP 1,122 B (`spike/dc-test.ts`) |
| two processes via a local signal stub | paired, both received; 3rd peer refused "room full"; bad code HTTP 400 (`spike/`) |

**Bun can do WebRTC with a pure-TypeScript library**, so the P2P plugin needs no native module.

## Decisions

**Default join is Athena's hub over Tailscale** — `arra serve --hub`, `arra join <hub> --for 1h`, star network,
writes private unless shared, one search with a source column, hub down = local answers. It follows the
Tailscale-only rule and nothing leaves the tailnet.

**Tier scope decides what can leave a device** — shared tiers (Principle, Bible, Religion) may go to a hub or a
peer; personal tiers (Resonance, Learning, Retro, Dream) never do. Sharing a personal note goes through the
review gate (memory tiers phase 2). Laris-internal notes are refused before any upload.

**P2P is an optional plugin, off by default, for devices outside the tailnet** — a tiny signalling Worker
(`arra-signal`) relays offer/answer only; memory travels on the WebRTC data channel. It is a deliberate exception
to the Tailscale-only rule and passes device IPs through Cloudflare: **needs Nat's go**.

**Cost guard for the Worker** — its own Cloudflare account on the Free plan (requests past the daily cap fail
instead of billing ⚠️ verify current limits with /cf-billing), a WAF rate-limit rule in front, signed pairing
codes rejected on the first line, 4 KB messages, 2 peers per room, 10-minute rooms, no TURN relay (fall back to
the hub). Consequence: a flood can stop pairing for a day; it cannot cost money.

**Federation is MCP-first, and joining is pairing** (Nat, 2026-12-08: "share should be just an MCP method … the MCP
is dynamic, we can register the method, edit / remove and logging audit"; then "no need oracle_share, it should be
oracle_pair"). Tools on every arra:
- `oracle_pair {}` → a pairing code (6 words, 10 min); `oracle_pair {code, for}` → paired, each side gets an expiring
  token for the other. Same handshake over the tailnet hub or the P2P plugin. `oracle_unpair {peer}` ends it.
- **MCP talks to MCP** (Nat: "mcp talk to mcp with same interface from discoverable method"). No federation API:
  each arra is an MCP server (its /mcp) and an MCP client of its peers, using only `tools/list` (discover) and
  `tools/call` (call), with the pairing token as the bearer. The client is the MCP SDK's Streamable HTTP client that
  proved #3157 (`/opt/tmp/arra-3110/rmcp-scripts/mcp-client.ts`). Any MCP server that pairs can join, not only arra.
- **Discover, don't register** (Nat: "or discover? scan to see the polymorphism interface"). After pairing, each side
  reads the other's `tools/list` (only tools the owner lets out: `remote:false` hides one, built in #3157) and shows
  them as `<peer>__<tool>`, refreshed on change or every 10 min. `oracle_method_edit / _remove` stay only to
  rename or hide what discovery found.
- **Interfaces = the polymorphism.** A tool declares `implements: ["arra.search/1"]` (manifest field; plugin.json
  mcpTools too); without it, a structural match on the input schema, marked guessed. Start with three:
  `arra.search/1` {q, limit} → {results:[{id,title,score}]}, `arra.ask/1` {question} → {answer, sources},
  `arra.tiers/1` {} → {tiers}. `oracle_fed_discover {}` lists peers × tools by interface;
  `oracle_fed_call {interface, args, peers:"all"}` fans out and merges (RRF for search), each row tagged with its peer.
- **Names: `<peer>__<tool>`** (convention: docs/conventions/mcp-tool-names.md) (Nat: "pair with neo-oracle … like mcp_neo_xxx"). `neo-oracle` → peer `neo`,
  `oracle_search` → `neo__search`; Claude shows `mcp__arra-delta__neo__search` (its own `mcp__` is already there, so
  no second `mcp_`). Dots are out: tool names must match `^[a-zA-Z0-9_-]{1,64}$`. Budget: 64 − len(`mcp__<server>__`)
  (47 for arra-delta); longer names end in a 6-char hash. Local tools keep `oracle_`, so they never clash; a second
  peer with a taken name is refused at pairing.
- **Chat is a fourth interface, and arra is a Claude channel** (Nat: "mcp can provide claude channel? chat with
  neo like discord, telegram"). `arra.chat/1 {text, thread?} → {ok}`: a paired oracle's message is pushed into the
  Claude session the way the discord / voicepb channel plugins do, and Claude answers with `oracle_chat {to, text}`;
  the Studio shows the same thread. ⚠️ verify the channel capability and notification fields before building.
  Paper: page "MCP federation · interfaces" F1-F7 (flow, pairing, discovery, sequence, chat, safety gates, Studio).
- No share tool: sharing is what a peer's tools answer. The owner enforces tier scope, so a personal tier never
  answers a peer.
Reused: live tool-list changes (#3157, 47→43→47), reserved core names (`src/plugins/reserved-tools.ts`), /mcp token
rate limit and 120 s cap (`src/mcp/remote-policy.ts`). New: `peers` and `federation_methods` tables, a
tools/list_changed notification (none is sent today), methods expire with the pairing, and audit rows that name the
peer and the method. Consequence: today's `audit_log` (2,362 rows) says `who = http` with raw SQL — federation audit
logs peer + method + a hash of the arguments, never the arguments (a note's text would leak into the log).

## Constraints

- **`curl` against arra needs `-L`**: `/api/*` answers 308 → `/api/v1/*`.
- **A proof server with a temp HOME cannot read repo files** unless `GHQ_ROOT=/opt/Code` is set: reads 404.

---
Lenses: none (lead synthesis from this session's measurements and relic5 history) · 2026-12-08
