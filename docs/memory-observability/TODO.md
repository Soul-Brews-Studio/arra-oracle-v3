# Memory observability — todo

Status as of 2026-12-08. `[x]` means verified by running it, not by assuming.
Tracking: TODO.md only.

## Done — verified

- [x] Re-sort preview on a fresh copy of the live DB.
      Verified: `curl -sL -X POST :47861/api/tiers/resolve -d '{"dry_run":true}'` → total 8,163: bible→resonance 7,938,
      learning→dream 179, pattern→learning 25, learning→resonance 21. Boot applied 0052 cleanly.
      Surprise: the 179 + 21 are other oracles' files under `ψ/learn/.../origin`.

## Now — in flight

- [ ] **Folder rules skip `ψ/learn/**`** (`src/tiers/resolve.ts`), unit test with a mirrored resonance path.
      สมมติฐาน: the 200 extra moves are all ψ/learn mirrors → คาดหวัง: preview = bible→resonance 7,938 + pattern→learning 25 only.
      ตรวจสอบ: `curl -sL -X POST :47861/api/tiers/resolve -d '{"dry_run":true}'` on the proof copy.
- [ ] **Find why searches are not logged** — trace each door (MCP oracle_search, HTTP /api/search, Studio, search chain).
      สมมติฐาน: at least one door never calls `logSearch` → คาดหวัง: one search per door adds one row each.
      ตรวจสอบ: `sqlite3 <copy> 'select count(*) from search_log'` before/after one call per door on :47861.
- [ ] **Log reads** — `oracle_read` and Studio note opens write `document_access` with `access_type='read'`; search logs all ids.
      สมมติฐาน: read logging is one call in two places → คาดหวัง: a read after a search shows as `read` for that id.
      ตรวจสอบ: `select access_type,count(*) from document_access group by 1` on the copy after search+read.

## Next — not started

- [ ] Used-vs-noise report per tier (`GET /api/tiers/usage` + `oracle_tier_usage`): returned, read, ratio, 30/90 days.
- [ ] relic5 quote check: nightly, did a returned note's text appear in the session after it. Unknown: cost per night.
- [ ] Live re-sort with `oracle_tier_resolve {dry_run:false}` — **Nat's go only**, after the ψ/learn fix.

## Deferred — decided, not scheduled

- [ ] Cross-encoder rerank. Revisit only if the usage report shows boosted tiers still returning noise.

## Open questions

- Count a snippet-only answer (no read) as used? Provisional no — the relic5 quote check decides it later.
