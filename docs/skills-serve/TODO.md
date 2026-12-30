# skills-serve — todo

Status as of 2026-12-21. `[x]` means verified by running it, not by assuming.
Tracking: TODO.md + issue #3127.

**Outcome: skills shipped as a plugin, not as core code.** Pivot of 2026-12-08 (SPEC.md): the plugin is
`Soul-Brews-Studio/arra-skills`, installed to `~/.arra/plugins/skills`. Nothing for it lives in this repo's `src/`.
Core gives it only the loader surfaces it already had (mcpTools, apiRoutes, pages, menu) and `ctx.host.vector`
(plugin SDK 0.2.2) for embeddings.

## Done — verified

- [x] Baseline measured (numbers in SPEC.md).
      Verified: python walk of `~/.claude/skills` → `with SKILL.md 493 · symlinked 66 · name!=folder 10 · junk 71`.
- [x] Plan filed as issue #3127.
- [x] **Plugin** `arra-skills` @ `4b926a4`: shelf reader (live scan, mtime cache, safe paths, junk files skipped),
      writable store `~/.arra/skills/store/`, sources in `~/.arra/skills/sources.json`, removes go to tombstones.
      Verified (#3127, 2026-12-08): list count 493 == disk; add shows in search on the next call with no restart;
      remove prints a tombstone path; removing a skill of the read-only `claude` source is refused.
- [x] **MCP tool `oracle_skills`**, `action` = list · search · get · add · remove · sources.
      Verified: fresh `bin/mcp.ts` over stdio, `tools/list` has `oracle_skills`.
- [x] **HTTP** `/api/v1/plugins/skills/{list,search,get,file,sources}` (GET); `add` / `remove` are POST only.
      Verified: `GET add` → 405; `get` sha256 of `ascii-diagram/SKILL.md` matches `shasum -a 256`.
- [x] **Studio page**: Workspace › Skills (`/map?view=skills`): search, reader, files with sha256, add form.
- [x] **Search**: lexical (name x3, description x2, body; Thai via `Intl.Segmenter`), "วาด ascii diagram" top 3
      has `ascii-diagram`.
- [x] **Vector search**: arra-skills PR #1 (`6b2c7bf`). `name + description` embedded with core's configured
      embedder through `host.vector`, cached by the sha256 of that text and by model, fused with the lexical ranking
      (reciprocal rank). Without an embedder, or when it fails, the answer is `mode: "lexical"` with a `reason`.
      Verified 2026-12-21 on a dev server: `search?q=worktree` answers `mode: "hybrid"`.
- [x] **Symlinks out of a skill folder**: arra-skills PR #1 added an opt-in `follow_links_into` per source in
      `sources.json`; the default still refuses (403).
- [x] **10-query comparison script**: arra-skills PR #2, merged 2026-12-21 as `783a7d7`, `just compare` (plugin
      search vs lexical-only, top 3).
      Run 2026-12-21 on a 585-skill shelf: plugin hybrid in 10/10, same #1 in 8/10, top-3 overlap 22/30. Hybrid
      found a transcription skill and the screenshot-OCR skill where lexical-only did not.

## Open

- [ ] **Retire the old `skills` MCP** (the e5 snapshot index), with a row in docs/RETIRED.md.
      **Decided 2026-12-21: do not retire yet.** The old MCP stays as a fallback and no RETIRED.md row is added.
      Revisit after the same ten queries of `just compare` have been asked of the old MCP.
- [ ] **One listed skill whose SKILL.md links outside its folder** (named in #3127), so `get` refuses it (403).
      **Decided 2026-12-21: the plugin keeps refusing by default.** The skill is not edited and the default is not
      loosened (the link target is in another org's repo). The shelf owner opts in by listing the target root under
      `follow_links_into` for the `claude` source in `~/.arra/skills/sources.json`, as in the arra-skills README,
      section Safety, "Opting in to links that leave a skill folder". That is machine config, not code here.
- [ ] SEP-2640 resources. Blocked on SDK 2.x (see SPEC).

## Open questions

- Should the old `skills` MCP stay as a fallback? Pro: works without arra running. Con: a second,
  stale answer to the same question — the exact trap /trinity names.
  **Decided 2026-12-21: yes, for now.** It deletes nothing and answers when arra is down. Retire it (with a
  RETIRED.md row) only after the ten `just compare` queries have also been run against it.
