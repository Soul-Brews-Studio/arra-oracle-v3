# Memory tiers — todo

Status as of 2026-12-08. `[x]` means verified by running it, not by assuming.
Tracking: TODO.md only.

## Done — verified

- [x] Design in Paper: T1 ladder, T2 Memory page with tier tabs, T3 tier editor with on/off switches.
      Verified: Paper screenshots reviewed 2026-12-08; Handoff off, Pattern renamed Guide per Nat.
- [x] **Studio** (`frontend/src/pages/memory-tiers/`, `frontend/src/api/tiers.ts`, Settings tab, menu) — T2 /memory tier tabs and T3 tier editor, on the defaults
      Resonance, Learning, Retro, Dream, Archive (+ the Superseded view), with Bible, Experience, Religion shipped off.
      Verified: ego-browser screenshots of /memory?tier=learning (menu open), /memory?tier=superseded and /settings/tiers against a mocked /api/tiers
      (scratch, not the repo): one `[role=tablist]` row on /memory; a move dropped the card and said "tier written into the file"; switching Bible on put it at
      the bottom of the ladder; the Superseded switch off hid its tab, and `?tier=superseded` still opened it; Save sent PUT `{ tiers, views: { superseded: { enabled } } }`
      with `order` renumbered 1..8 and Archive last; /superseded redirects to /memory?tier=superseded; /learn keeps the add-a-note form.
      Not yet verified against the real backend (built in parallel): the GET/PUT `views` shape is an assumption until `src/routes/tiers/` carries it.

## Now — in flight

- [ ] **Backend** (`src/tiers/`, `src/routes/tiers/`, schema, indexer, search, MCP) — the API contract in SPEC.md.
      สมมติฐาน: a `tier` column + setting list covers every case → คาดหวัง: counts sum to the document count.
      ตรวจสอบ: `bun test --isolate tests/http/tiers/ tests/unit/tiers/` green; backfill on a copy of the DB gives bible=7,938, guide=25.

## Next — not started

- [ ] Fade: what `fade` does to ranking over time. Unknown: the half-life per setting — measure on real queries first.
- [ ] Climb suggestions (Learning → Guide when seen 3+ times). Unknown: what counts as "seen".

## Open questions

- Should `distillation` map to `guide` or `learning`? Provisional: learning (it is a summary, not steps).
