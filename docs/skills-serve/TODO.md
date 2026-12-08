# skills-serve — todo

Status as of 2026-12-08. `[x]` means verified by running it, not by assuming.
Tracking: TODO.md + issue #3127.

## Done — verified

- [x] Baseline measured (numbers in SPEC.md).
      Verified: python walk of `~/.claude/skills` → `with SKILL.md 493 · symlinked 66 · name!=folder 10 · junk 71`.
- [x] Plan filed as issue #3127.
      Verified: `gh issue create` → https://github.com/Soul-Brews-Studio/arra-oracle-v3/issues/3127

## Now — in flight

- [ ] **Shelf reader** `src/skills/` (scan, frontmatter, cache, safe path).
      สมมติฐาน: live scan + mtime cache is cheap → คาดหวัง: cold list of 493 < 1 s, warm < 50 ms
      ตรวจสอบ: `bun test --isolate tests/unit/skills/` + timing line in the test output
- [ ] **Search** lexical + optional vector blend.
      สมมติฐาน: name/description weighting finds the obvious skill → คาดหวัง: "วาด ascii diagram" top-3 has `ascii-diagram`
      ตรวจสอบ: stdio proof script, `search` action
- [ ] **Surfaces**: `oracle_skills` tool, group `skills`, rest-map, routes `/api/skills*`.
      สมมติฐาน: list over MCP == disk count → คาดหวัง: 493
      ตรวจสอบ: fresh `bin/mcp.ts` over stdio; `curl /api/v1/skills | jq .count`
- [ ] **Never stale**: create a skill after start.
      สมมติฐาน: no restart needed → คาดหวัง: new name in `list` on the next call
      ตรวจสอบ: test writes a temp skill dir under `ORACLE_SKILLS_DIRS`, calls list twice

## Next — not started

- [ ] Gate (tsc, `tsc -p cli`, scoped tests), merge to delta, restart :47790, stdio proof on the live shelf.
- [ ] Retire the old `skills` MCP entry once `oracle_skills` search matches it (trinity row in docs/RETIRED.md).
      Unknown: how close lexical-only gets to the e5 search; compare on 10 queries before retiring.

## Deferred — decided, not scheduled

- [ ] Studio page "Skills". Revisit after the API settles.
- [ ] SEP-2640 resources. Blocked on SDK 2.x (see SPEC).

## Open questions

- Should the old `skills` MCP stay as a fallback? Pro: works without arra running. Con: a second,
  stale answer to the same question — the exact trap /trinity names. Provisional: retire after compare.
