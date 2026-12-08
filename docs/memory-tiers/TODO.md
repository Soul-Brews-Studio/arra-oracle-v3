# Memory tiers — todo

Status as of 2026-12-08. `[x]` means verified by running it, not by assuming.
Tracking: TODO.md only.

## Done — verified

- [x] Design in Paper: T1 ladder, T2 Memory page with tier tabs, T3 tier editor with on/off switches.
      Verified: Paper screenshots reviewed 2026-12-08; Handoff off, Pattern renamed Guide per Nat.
- [x] **Studio** (`frontend/src/pages/memory-tiers/`, `frontend/src/api/tiers.ts`, `frontend/src/components/SupersedeTrace.tsx`, Settings tab, menu) — T2 /memory tier tabs and T3 tier editor, on the defaults
      Resonance, Principle, Learning, Retro, Dream, Archive (+ the Superseded view), with Bible, Experience, Religion, Inbox, Handoff shipped off.
      Verified: ego-browser screenshots against a mocked /api/tiers (scratch, not the repo): one `[role=tablist]` row on /memory reading
      Resonance · Principle · Learning · Retro · Dream · Superseded | Archive; a move dropped the card and said "tier written into the file"; switching Bible on put it at
      the bottom of the ladder; the Superseded switch off hid its tab and `?tier=superseded` still opened it; Save sent PUT `{ tiers, views: { superseded: { enabled } } }`
      with `order` renumbered and Archive last; Superseded cards and a Search result with `chain` draw the trace (old → (date · reason) → new, "replaced 2×" expands it);
      /superseded, /evolution redirect to /memory?tier=superseded, /handoff to ?tier=handoff, /learn to ?tier=learning; the New note / Edit panel, Archive / Restore (no soft-delete),
      the empty, off-by-URL and loading states, and the "Re-sort existing notes?" bar (Preview, Apply) all ran against the mock; History left the menu, Traces is under Search.
      Not yet verified against the real backend (built in parallel): the GET/PUT `views` shape and the `chain` field are assumptions until `src/routes/tiers/` and search carry them.

## Now — in flight

- [ ] **Backend** (`src/tiers/`, `src/routes/tiers/`, schema, indexer, search, MCP) — the API contract in SPEC.md.
      สมมติฐาน: a `tier` column + setting list covers every case → คาดหวัง: counts sum to the document count.
      ตรวจสอบ: `bun test --isolate tests/http/tiers/ tests/unit/tiers/` green; backfill on a copy of the DB gives resonance=7,938, learning=483,248, retro=33,005.
- [ ] **Studio** (`frontend/src/pages/memory-tiers/`, Settings tab, menu) — T2 and T3.
      สมมติฐาน: tier tabs replace Learn's single tab and the History › Superseded tab → คาดหวัง: two tab rows max.
      ตรวจสอบ: `bun test --isolate frontend/` green; ego-browser screenshot of /memory and /settings/tiers.
      ตรวจสอบ: `bun test --isolate tests/http/tiers/ tests/unit/tiers/` green; backfill on a copy of the DB gives bible=7,938, guide=25.

## Next — not started

- [ ] Phase 2: `agents_only` + `review` per tier, Review tab, ledger, oracle_review / oracle_review_revise (SPEC Phase 2).
      Starts after feat/memory-tiers-api and feat/memory-tiers-ui merge — same files, so not in parallel with them.

- [ ] Fade: what `fade` does to ranking over time. Unknown: the half-life per setting — measure on real queries first.
- [ ] Climb suggestions (Learning → Guide when seen 3+ times). Unknown: what counts as "seen".

## Open questions

- Should `distillation` map to `guide` or `learning`? Provisional: learning (it is a summary, not steps).
