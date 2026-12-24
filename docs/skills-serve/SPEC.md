# skills-serve — spec

arra serves the agent skill shelf (`~/.claude/skills/*/SKILL.md` on the host running arra) over MCP
(`oracle_skills`) and HTTP (`/api/skills`), read live from disk. Issue #3127.

> **Status 2026-12-21:** shipped as the plugin `Soul-Brews-Studio/arra-skills` (see the Pivot below), not in core.
> Routes are `/api/v1/plugins/skills/*`, not `/api/skills`, and search is hybrid (vectors via `host.vector`) since
> arra-skills PR #1; PR #2 (`783a7d7`) added `just compare` against lexical-only.
> What is done and what is open: TODO.md.

## Why it exists

Measured on m5, 2026-12-08 11:33:

| what | number |
|---|---|
| skill dirs with SKILL.md | 493 (of 495 dirs) |
| indexed by today's `skills` MCP (snapshot 2026-12-01) | 441 |
| SKILL.md newer than that snapshot | 109 |
| symlinked skill dirs | 66 |
| frontmatter `name` missing or != folder | 10 (9 have no `description` either) |
| files / bytes in the shelf | 2,512 / 33.1 MB, plus 71 junk (`__pycache__`, `.pyc`, dotfiles) |

**The search agents use today misses about 1 in 5 skills.** `skills_search` reads a manifest built by
hand on 12-01 by two scripts outside any repo; nothing rebuilds it. That is why the design reads
**live from disk** instead of building a better snapshot.

## Pivot (Nat, 2026-12-08 11:40): a plugin that can also add / register skills

**Skills is a plugin, not core** — repo `Soul-Brews-Studio/arra-skills`, installed at `~/.arra/plugins/skills`,
using loader surfaces that exist today (mcpTools, apiRoutes, pages, menu; plugin tools reach `tools/list`
via `src/mcp/plugin-tools.ts`). **Storage is files**: writable store `~/.arra/skills/store/`, registered
sources in `~/.arra/skills/sources.json` (default `~/.claude/skills`, read-only).
Consequence: `remove` only touches the store and moves to `~/.arra/skills/tombstones/`; a skill in
`~/.claude/skills` can never be removed through arra, by design. Vectors are deferred (lexical first).

## Non-goals

- **Not a public site.** Publishing to Pages stays in arra-oracle-skills-cli (#550, live since 12-01).
  No leak sweep here: arra serves its own host's shelf to its own agents.
- **Not SEP-2640 `skills/list` yet.** arra is on `@modelcontextprotocol/sdk` 1.29, which has no
  skills extension (the reference uses `@modelcontextprotocol/server` 2.4). Tools first.
- **Not installing or editing skills.** Read-only.

## Decisions

**Live read, cache keyed by path + mtime + size** — a new or edited SKILL.md shows on the next call.
Consequence: the first `list` after a cold start reads 493 small files; that is the price of never stale.

**Search = lexical always, vectors when an embedder answers** — name x3, description x2, body;
Thai through `Intl.Segmenter`. Vectors of `name + description`, cached on disk by content sha256,
so only changed skills re-embed. Consequence: with the embedder down, results still come, labelled `lexical`.

**Symlinked skill dirs are normal** — 66 of 493. Resolve the skill root first; refuse only a FILE
whose real path leaves that root, plus `..` and absolute paths.

**Bad frontmatter is a warning, not an exclusion** — 10 skills would vanish otherwise. Fall back to
the folder name and the first paragraph as description.

**One tool, `oracle_skills`, in group `skills`** — action list | search | get | dirs, so `oracle_tools`
can switch it off like any group.

## Constraints

- **Skip junk** (`__pycache__`, `*.pyc`, dotfiles, `node_modules`): #551 hashed git-ignored `.pyc`
  into a public index; the same files are in this shelf (71).
- **File cap on `get`** (1 MB, text only) — the shelf holds 33 MB, some of it binary.
- **≤ 250 lines per file; tests under `tests/`; `bun test --isolate`.**

## Deferred: SEP-2640 resources (`skill://name/SKILL.md`)

Plausible once arra moves to SDK 2.x. **Test first**: does SDK 1.29 `registerResource` with a
template list 493 resources without slowing `initialize`?

---
DNA lenses: none · --quick (problem studied the same morning: /learn x4 agents + skills-cli #550 traps) · 2026-12-08
