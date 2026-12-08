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

**Federation is MCP-first** (Nat, 2026-12-08: "share should be just an MCP method … the MCP is dynamic, we can
register the method, edit / remove and logging audit"). Joining, sharing and calling are MCP tools on the hub:
`oracle_federation_join {name, for}` (member row + its own expiring token), `oracle_method_register / _edit /
_remove {name, description, inputSchema}` (shows in the hub's tools/list as `fed.<member>.<name>`, forwarded to the
member's own /mcp over the tailnet), `oracle_share {note, tier}` (shared-scope tiers only). Reused: live tool-list
changes (#3157, 47→43→47), reserved core names (`src/plugins/reserved-tools.ts`), /mcp token rate limit and 120 s
cap (`src/mcp/remote-policy.ts`). New: a `federation_methods` table, a tools/list_changed notification (none is sent
today), method expiry with the join, and audit rows that name the member and the method. Consequence: today's
`audit_log` (2,362 rows) says `who = http` with raw SQL — the federation audit must log member + method + a hash of
the arguments, never the arguments themselves (a shared note's text would leak into the log).

## Constraints

- **`curl` against arra needs `-L`**: `/api/*` answers 308 → `/api/v1/*`.
- **A proof server with a temp HOME cannot read repo files** unless `GHQ_ROOT=/opt/Code` is set: reads 404.

---
Lenses: none (lead synthesis from this session's measurements and relic5 history) · 2026-12-08
