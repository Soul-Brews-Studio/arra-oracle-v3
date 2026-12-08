# Memory observability — todo

Status as of 2026-12-08. `[x]` means verified by running it, not by assuming.
Tracking: TODO.md only.

## Done — verified

- [x] A · Folder rules skip `ψ/learn/**` (`src/tiers/resolve.ts` isMinedCopy, 692ea216).
      Verified: preview on the fresh copy → total 7,963: bible→resonance 7,938, pattern→learning 25 (was 8,163).
- [x] B · Tenant searches are logged; search_log keeps up to 50 ids (fff3c150).
      Verified: on the copy, `GET /api/search` with X-Oracle-Tenant: search_log 58 → 59 (was 58 → 58, only access rows grew).
      Surprise: the gap was one branch — the tenant path (every MCP search) never called logSearch.
- [x] C · Reads write document_access 'read' (`src/tools/read-log.ts`, fff3c150).
      Verified: `GET /api/v1/read?id=…` → 200 and read rows 0 → 1. tests/http/search/observability-log.test.ts red without the fix.
- [x] D · `GET /api/tiers/usage` + `oracle_tier_usage` (19642a75).
      Verified: search then read one hit → learning returned 158, used 1, noise 157 (used_ratio 0.006). 171 tier+tool tests pass.

- [x] Re-sort preview on a fresh copy of the live DB.
      Verified: `curl -sL -X POST :47861/api/tiers/resolve -d '{"dry_run":true}'` → total 8,163: bible→resonance 7,938,
      learning→dream 179, pattern→learning 25, learning→resonance 21. Boot applied 0052 cleanly.
      Surprise: the 179 + 21 are other oracles' files under `ψ/learn/.../origin`.

## Now — in flight

- [ ] Live re-sort — **Nat's go only**: `oracle_tier_resolve {dry_run:false}` moves 7,963 rows.

## Next — not started

- [ ] relic5 quote check: nightly, did a returned note's text appear in the session after it. Unknown: cost per night.

## Deferred — decided, not scheduled

- [ ] Cross-encoder rerank. Revisit only if the usage report shows boosted tiers still returning noise.

## Open questions

- Count a snippet-only answer (no read) as used? Provisional no — the relic5 quote check decides it later.
