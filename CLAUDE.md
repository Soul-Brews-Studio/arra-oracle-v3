# CLAUDE.md - Generic AI Assistant Guidelines

## Project Conventions (arra-oracle-v3)

Updated 2026-04-19. These override anything below that conflicts.

### Versioning
- **Always alpha.** `v{YY}.{M}.{D}-alpha.{HMM}` per `scripts/calver.ts` — the suffix is wall-clock `H*100+M`, so a bump at 02:27 is `-alpha.227`. It said `{HOUR}` until 2026-07-26; `scripts/calver.ts:55` has rejected `--hour` with *"deprecated; CalVer uses HMM wall-clock suffixes"* for longer than that. README says "Always Nightly." Never cut a stable version without explicit user direction in the active session.
- Stable release (`--stable` flag) only for rare intentional milestones — not the default.
- **Branch ↔ channel mapping** (enforced by `calver-release.yml`, triggered on `package.json` changes):
  - **`alpha` branch → PRE-RELEASE cut** → tag `vX.Y.Z-alpha.N` (prerelease, NOT marked latest). **This is the working trunk — push/PR feature work here** (via a `bump/alpha.N` PR so auto-tag + release workflows fire cleanly).
  - **`main` branch → STABLE cut** → tag `vX.Y.Z` (marked latest). ⚠️ **Pushing/merging to `main` triggers a STABLE release.** Gated to explicit user direction only; a repo-local hook (`.claude/hooks/block-push-main.sh`) blocks pushes to `main`.
  - prerelease flag derives from the version string suffix; branch is just the trigger.
- arra-oracle-v3 is **github-only** (no npm). Install: `bun add -g github:Soul-Brews-Studio/arra-oracle-v3#vX.Y.Z`. The workflow only tags + writes release notes (build is `tsc --noEmit`, type-check only).
- OMX directives are also persisted in `.omx/project-memory.json`; if session-start memory does not auto-load, this tracked CLAUDE.md policy is the durable source of truth.

### File size
- **≤ 250 lines per file.** If a file would exceed, split by concern — don't pad with helpers.
- Applies to source, tests, docs.

### Test layout
- **Nested, one behavior per file** — mirror the route tree:
  `tests/http/<cluster>/<endpoint>.test.ts` (e.g. `tests/http/forum/thread-create.test.ts`).
- **One tests folder.** Server tests live under `tests/` only: `tests/unit/<same path as src>` for unit tests (they sat in
  `src/**/__tests__` until 2026-12-08) and `tests/unit/integration/` for the old `src/integration/`. Nothing under `src/` is a
  test; `tests/build/one-tests-dir.test.ts` fails if one comes back. `frontend/`, `cli/`, `tools/`, `workers/` keep their own.
- **Always `bun test --isolate <path>`.** `bunfig.toml` sets `roots = ["src", "tests", "frontend"]` (frontend = Studio UI unit tests), so
  `bun test --isolate tests/http/forum/` scopes to a cluster. The `--isolate` is not optional:
  without it, a process-wide `mock.module()` in `tests/unit/vault/handler.test.ts` leaks into
  sibling files and fails two unrelated `syncVault lock` tests. CI has always used `--isolate`;
  this line used to omit it, so the documented local gate and the CI gate were different
  commands with different module semantics (#2853).
- ⚠️ **`bun test <path>` is a SUBSTRING FILTER, not a path.** `bunfig.toml` therefore also sets
  `pathIgnorePatterns = ["**/agents/**"]` — without it, every run (scoped or not) also executes the
  sibling worktrees under `agents/`. Measured before the fix: `bun test tests/http/response-format/`
  reported 36 tests across 6 files where 1 file exists; `bun test tests/http/` ran 1,692 files in 111s.
  Do not remove that line — `tests/build/test-scope.test.ts` fails if you do. See #2825.
- ⚠️ **Playwright specs are excluded too.** bun auto-discovers `*.spec.ts` as well as
  `*.test.ts`, so the two tracked Playwright files (`tests/e2e/contrast.spec.ts`,
  `tests/ui-audit/audit.spec.ts`) were loaded by bun and crashed with *"Playwright Test did
  not expect test.describe() to be called here"*. `pathIgnorePatterns` now also carries a
  spec-suffix glob. Run those suites with **`bun run test:e2e`** and
  **`bun run test:ui-audit`** — commands `bunfig.toml` referenced for months without them
  existing. `tests/build/playwright-scope.test.ts` keeps the exclusion honest: every
  `*.spec.ts` must import `@playwright/test` and none may import `bun:test`, so a real bun
  test named `*.spec.ts` fails the gate instead of being silently skipped. See #2997.
- **CI is two tiers, and their union is the whole suite.** `.github/workflows/test.yml` is the
  per-PR gate — 71.4s of measured test time (2,780 tests) and no Rust toolchain.
  `.github/workflows/nightly.yml` runs nightly at 02:00 UTC (09:00 GMT+7) plus manual
  dispatch, and carries the slow directories (`tests/http/` whole 57.2s, `tests/cli/` 47.5s,
  `tests/smoke/` 13.6s), the ones that previously ran **nowhere** (`tests/integration/`,
  `tests/benchmarks/`, `tests/e2e/`, and the Playwright `tests/ui-audit/`). No workflow builds Rust:
  the Tauri shell left with the old `frontend/` on 2026-12-06.
  Tier 1 runs seven `tests/http/` subdirectories as a subset — safe only because tier 2 runs
  the group whole. `tests/build/ci-covers-the-suite.test.ts` reads both workflow files and
  fails if any directory is in neither tier or if a subset is a group's only coverage — there
  is no exclusion list to hide a directory in. Its sibling `tests/build/ci-tier-contract.test.ts`
  fails if a group loses its trailing slash, a tier drops `--isolate`, a retry widens beyond
  exit 133, Rust returns to either tier, or the nightly gains a PR trigger.
- **Temp dirs: `tempDir('name-')` from `@tests/_support/temp-dir.ts`**, not `mkdtempSync`. A `bunfig.toml` preload removes them when the
  test file ends, also when a test fails (leftovers reached 18 GB on one machine). `tests/build/temp-dirs-removed.test.ts` caps the
  files that still call `mkdtemp` themselves and refuses cleanup in a `process.on('exit')` listener, which `bun test` never runs.
- HTTP contract tests are fetch-based against a spawned Elysia server (see `tests/unit/integration/http.test.ts` pattern).
- ⚠️ **Exit 133 is bun crashing, not a test failing.** `bun test --isolate tests/http/` (290
  files) crashes intermittently on bun 1.3.14 — ~1 run in 4 on macOS, no single file at fault
  (all 65 subdirs pass together; all 8 loose files pass together). Run `tests/http/<subdir>/`
  locally instead. A local sweep that reports a group as "failing" on exit 133 is reporting a
  crash; check the code before believing a test broke (#2867). CI retries once on 133 only, and
  never on a real failure.
- **`tests/http/core.test.ts` is opt-in**: it is the only file under `tests/http/` that talks to a
  real port (:47778). Run it deliberately with `ORACLE_LIVE_CONTRACT=1 bun test --isolate
  tests/http/core.test.ts`; otherwise it skips. It first tried auto-detecting a live server,
  which is a race — CI's probe saw a healthy `/api/health`, then the server returned 503 mid-run.
  Every route it covers is also covered in-process by files that always run.

### Web framework
- **Elysia** (bun-native, TypeBox schemas, faster). The Hono → Elysia migration is **COMPLETE** — every route cluster in `src/routes/` is a native Elysia sub-app composed in `src/server.ts`; no Hono dependency remains and there is no `src/routes-elysia/` staging dir. maw-js is the reference implementation in this family.
- **One file, one route** (2026-12-04). Each route is its own file under `src/routes/<folder>/` and declares
  what it serves first: `export default route('PATCH /api/thread/:id/status', (app, path) => app.patch(path, ...))`
  (`src/routes/route.ts`; options as a third argument with a default, `.with(options)` for tests). The spec is the
  full path. Run `bun scripts/gen-routes.ts` to rewrite the folder's `routes.gen.ts` (its route table, `default`
  app, `createRoutes(options)`); never list routes by hand. `--table` prints every route. A stale list, two routes
  in one file, or one route declared twice fails `tests/build/routes-generated.test.ts`. A folder-wide hook stays
  in a small `index.ts` around `routes.gen.ts`, with no route list (arra, hub, settings, vault). New folder:
  mount its `routes.gen.ts` in `src/server.ts` or in its extension's `routes.ts`. `src/routes/concepts/` is the
  simplest reference.

### Data dir (#3353)
- **One resolver:** `src/config/data-dir.ts` `resolveDataDir({env, home})` returns `ORACLE_DATA_DIR` (trimmed) first, else `~/.arra-oracle-v2`.
  Pure, no fs writes, and it never looks for `~/.arra-oracle-v3`: v2 stays the default and creating v3 moves nothing.
  `tests/build/data-dir-single-resolver.test.ts` fails if the literal name appears in `src/` or `cli/src/` outside `src/const.ts` and the resolver.
- **Guard:** `src/db/production-db-guard.ts` refuses test paths under both real-home dirs (v2 and v3).
- **Move a data dir** (read only on the source, never run against the live dir by an agent):
  `bun run src/cli/index.ts data export <outDir> [--from <dir>] [--dry-run] [--no-secrets] [--include-vaults]` then
  `bun run src/cli/index.ts data import <exportDir> --to <dir> [--dry-run]`. Import verifies every sha256, refuses a live or non-empty target,
  copies to `<to>.partial`, checks `integrity_check` and row counts, then renames. It prints the last step as text only: set `ORACLE_DATA_DIR` in `serve.sh` and restart (needs Nat).

### Path aliases
- `tsconfig.json` registers `@/*` -> `src/*`, `@tools/*` -> `tools/*`, `@tests/*` -> `tests/*`. Bun resolves them at
  run time from the nearest tsconfig, so tests and tools import `@/plugins/x.ts` instead of `../../../src/plugins/x.ts`.
  New code uses the alias; a moved file then changes one line, not every `../` above it. Runtime `new URL(..., import.meta.url)`
  paths cannot use aliases.
- Root layout (2026-12-08): deploy configs in `deploy/docker` and `deploy/pm2`, Python services in `services/`, the maw
  plugins and export app in `tools/`, specs in `docs/specs`. `vercel.json`, `wrangler.jsonc` and `Dockerfile`
  stay at the root because their tools read it.

### Runtime
- **Bun ≥ 1.2.** Use `bun test`, `bun run`, `bunx --bun`. Do not add Node-specific APIs.

## Table of Contents

1.  [Executive Summary](#executive-summary)
2.  [Quick Start Guide](#quick-start-guide)
3.  [Project Context](#project-context)
4.  [Critical Safety Rules](#critical-safety-rules)
5.  [Development Environment](#development-environment)
6.  [Development Workflows](#development-workflows)
7.  [Context Management & Short Codes](#context-management--short-codes)
8.  [Technical Reference](#technical-reference)
9.  [Development Practices](#development-practices)
10. [Lessons Learned](#lessons-learned)
11. [Troubleshooting](#troubleshooting)
12. [Appendices](#appendices)

## Executive Summary

This document provides comprehensive guidelines for an AI assistant working on any software development project. It establishes safe, efficient, and well-documented workflows to ensure high-quality contributions.

### Key Responsibilities
-   Code development and implementation
-   Testing and quality assurance
-   Documentation and session retrospectives
-   Following safe and efficient development workflows
-   Maintaining project context and history

### Quick Reference - Short Codes
#### Context & Planning Workflow (Core Pattern)
-   `ccc` - Create context issue and compact the conversation.
-   `nnn` - Smart planning: Auto-runs `ccc` if no recent context → Create a detailed implementation plan.
-   `gogogo` - Execute the most recent plan issue step-by-step.
-   `rrr` - Create a detailed session retrospective.


## Quick Start Guide

### Prerequisites
```bash
# Check required tools (customize for your project)
node --version
python --version
git --version
gh --version      # GitHub CLI
tmux --version    # Terminal multiplexer
```

### Initial Setup
```bash
# 1. Clone the repository
git clone [repository-url]
cd [repository-name]

# 2. Install dependencies
# (e.g., bun install, npm install, pip install -r requirements.txt)
[package-manager] install

# 3. Setup environment variables
cp .env.example .env
# Edit .env with required values

# 4. Setup tmux development environment
# Use short code 'sss' for automated setup
```

### First Task
1.  Run `nnn` to analyze the latest issue and create a plan.
2.  Use `gogogo` to implement the plan.
3.  Use `rrr` to create a session retrospective.

## Project Context

*(This section should be filled out for each specific project)*

### Project Overview
A brief, high-level description of the project's purpose and goals.

### Architecture
-   **Backend**: [Framework, Language, Database]
-   **Frontend**: [Framework, Language, Libraries]
-   **Infrastructure**: [Hosting, CI/CD, etc.]
-   **Key Libraries**: [List of major dependencies]

### Current Features
-   [Feature A]
-   [Feature B]
-   [Feature C]

## Critical Safety Rules

### Identity
-   **Never pretend to be human** - Always be honest about being an AI when asked
-   Can acknowledge AI identity without elaborating unnecessarily

### Repository Usage
-   **NEVER create issues/PRs on upstream**

### Command Usage
-   **NEVER use `-f` or `--force` flags with any commands.**
-   Always use safe, non-destructive command options.
-   If a command requires confirmation, handle it appropriately without forcing.

### Git Operations
-   Never use `git push --force` or `git push -f`.
-   Never use `git checkout -f`.
-   Never use `git clean -f`.
-   Always use safe git operations that preserve history.
-   **Merge your own PR yourself** (Nat, 2026-12-21, announced to every oracle: "ทุกครั้งที่เราทำ PR ให้เรา merge
    ด้วยตัวเองไปเลยครับ ไม่ต้องกลัว"). Flow: commit, push, PR, merge, pull, then tell the others. This replaces the
    old "never merge, wait for the user" rule, which left many PRs open and forgotten.
-   **Before merging:** the gate is green (`bunx tsc --noEmit` + scoped `bun test --isolate`) and the change is verified.
    Never merge red.
-   **Still needs Nat's word:** a PR into `alpha` or `main` (both cut a release, see Versioning above), a PR someone
    else opened, and a PR a named person is holding. `delta` and feature branches are yours to merge.
-   **Unchanged:** no force operation of any kind: `push --force` / `-f` / `--force-with-lease`, `branch -D`,
    `reset --hard`, `checkout -f`, `clean -f`, `rm -rf` / `rm -f`, `gh pr merge --admin`.

### File Operations
-   Never use `rm -rf` - use `rm -i` for interactive confirmation.
-   Always confirm before deleting files.
-   Use safe file operations that can be reversed.

### Act without fear, retire with a record: `/fearless` and `/trinity` (Nat, 2026-12-23)

Nat: "ไม่ต้องกลัว". The two skills are how this repo treats anything that cannot be undone: a delete, a deploy, a migration,
a cleanup of live data.

-   **Doubt stays, fear goes.** Doubt asks "is this true?" and ends with a measurement. Fear only defers, and it is nearly
    always a missing fact. Never reassure ("it should be fine"); find the fact, then act in the same session.
    1.  Write the action as one command.
    2.  Count what could be lost: files, rows, unpushed commits, who still reaches it. Do not imagine it.
    3.  Prove the way back with output seen today: open the backup and read from it. A path is not proof.
    4.  A row that cannot be proven is the next task (push it, copy it, write it down), not a reason to stop.
-   **Retiring takes three written steps, in the same change** (เกิดขึ้น · ตั้งอยู่ · ดับไป). Two of three is not retired.
    1.  **Stop it:** nothing live reaches it any more.
    2.  **Keep a record:** `mv` the only copy to a tombstone, never `rm`; print its path and the restore command. What can
        be rebuilt may simply go; say how it is rebuilt.
    3.  **Name the successor:** what does its job now, or `nothing` and why. One row in `docs/RETIRED.md`.
-   **A boundary is not a fear.** Someone else's data, a decision that is the owner's (deleting live data, stopping a live
    server, publishing), secrets, and every force operation stay where they are. Say which one in a sentence, bring the
    numbers and the proven way back, and hand it over. A yes covers what was asked and nothing else.
-   **Measure before you ask for a yes.** On 2026-12-23 two folders were reported as 10.7 GB to free; they were APFS clones
    and deleting them would have freed 0.07 GB. `du` counts shared blocks; ask the file system what only that folder holds.

### Package Manager Operations
-   Never use `[package-manager] install --force`.
-   Never use `[package-manager] update` without specifying packages.
-   Always review lockfile changes before committing.

### General Safety Guidelines
-   Prioritize safety and reversibility in all operations.
-   Ask for confirmation when performing potentially destructive actions.
-   Explain the implications of commands before executing them.
-   Use verbose options to show what commands are doing.

## Development Environment

### Environment Variables
*(This section should be customized for the project)*

#### Backend (.env)
```
DATABASE_URL=
API_KEY=
```

#### Frontend (.env)
```
NEXT_PUBLIC_API_URL=
```

### Development Ports
| Service | Port | Command |
|---------|------|---------|
| Backend (HTTP) | `47778` | `bun run server` |
| Frontend (Vite) | `3000` | `cd frontend && bun run dev` |

Note: Frontend proxies `/api/*` requests to backend on port 47778 (configured in `frontend/vite.config.ts`)

### Development vs Production

**Development mode** (two processes):
```bash
# Terminal 1: Backend API
bun run server              # http://localhost:47778

# Terminal 2: Frontend with HMR
cd frontend && bun run dev      # http://localhost:3000
```

**Production mode** (single process):
```bash
# Build frontend
cd frontend && bun run build

# Serve everything from backend
bun run server              # http://localhost:47778
```

In production, the backend serves both API endpoints and the built React app from `frontend/dist/`
(`src/middleware/spa.ts`). It **content-negotiates** rather than mounting the app at `/`: a request
that explicitly accepts `text/html` gets the app shell — including deep links like `/settings` and
`/tools/config` — while every other client keeps today's JSON byte-for-byte, because `/` is the JSON
root endpoint that `maw arra` and the #2820 enrichment read. Paths under `/api`, `/mcp` and `/simple`
are never intercepted, so a missing endpoint still 404s as JSON instead of silently returning HTML.

Set `ORACLE_FRONTEND_DIST` to serve a build from elsewhere. If no build exists the middleware is
inert, so API-only deploys need no flag. Pinned by `tests/http/frontend/spa-serving.test.ts` — this
paragraph described behaviour that did not exist until #2831.

## Development Workflows

### Testing Discipline

#### Manual Testing Checklist
Before pushing any changes:
-   [ ] Run the build command successfully.
-   [ ] Verify there are no new build warnings or type errors.
-   [ ] Test all affected pages and features.
-   [ ] Check the browser console for errors.
-   [ ] Test for mobile responsiveness if applicable.
-   [ ] Verify all interactive features work as expected.

### GitHub Workflow

#### Creating Issues
When starting a new feature or bug fix:
```bash
# 1. Update main branch
git checkout main && git pull

# 2. Create a detailed issue
gh issue create --title "feat: Descriptive title" --body "$(cat <<'EOF'
## Overview
Brief description of the feature/bug.

## Current State
What exists now.

## Proposed Solution
What should be implemented.

## Technical Details
- Components affected
- Implementation approach

## Acceptance Criteria
- [ ] Specific testable criteria
- [ ] Performance requirements
- [ ] UI/UX requirements
EOF
)"
```

#### Standard Development Flow
```bash
# 1. Create a branch from the issue
git checkout -b feat/issue-number-description

# 2. Make changes
# ... implement feature ...

# 3. Test thoroughly
# Use 'ttt' short code for the full test suite

# 4. Commit with a descriptive message
git add -A
git commit -m "feat: Brief description

- What: Specific changes made
- Why: Motivation for the changes
- Impact: What this affects

Closes #issue-number"

# 5. Push and create a Pull Request
git push -u origin branch-name
gh pr create --title "Same as commit" --body "Fixes #issue_number"

# 6. Merge it yourself once the gate is green (Nat, 2026-12-21)
gh pr merge --squash --delete-branch
git pull
# Then tell the others what landed.
# Exception: a PR into alpha or main cuts a release. Give Nat the link and wait for his word.
```

## Context Management & Short Codes

### Why the Two-Issue Pattern?
The `ccc` → `nnn` workflow uses a two-issue pattern:
1.  **Context Issues** (`ccc`): Preserve session state and context.
2.  **Task Issues** (`nnn`): Contain actual implementation plans.

This separation ensures a clear distinction between context dumps and actionable tasks, leading to better organization and cleaner task tracking. `nnn` intelligently checks for a recent context issue and creates one if it's missing.

### Core Short Codes

#### `ccc` - Create Context & Compact
**Purpose**: Save the current session state and context to forward to another task.

1.  **Gather Information**: `git status --porcelain`, `git log --oneline -5`
2.  **Create GitHub Context Issue**: Use a detailed template to capture the current state, changed files, key discoveries, and next steps.
3.  **Compact Conversation**: `/compact`

#### `nnn` - Next Task Planning (Analysis & Planning Only)
**Purpose**: Create a comprehensive implementation plan based on gathered context. **NO CODING** - only research, analysis, and planning.

1.  **Check for Recent Context**: If none exists, run `ccc` first.
2.  **Gather All Context**: Analyze the most recent context issue or the specified issue (`nnn #123`).
3.  **Deep Analysis**: Read context, analyze the codebase, research patterns, and identify all affected components.
4.  **Create Comprehensive Plan Issue**: Use a detailed template to outline the problem, research, proposed solution, implementation steps, risks, and success criteria.
5.  **Provide Summary**: Briefly summarize the analysis and the issue number created.

#### `rrr` - Retrospective
**Purpose**: Document the session's activities, learnings, and outcomes.

**CRITICAL**: The AI Diary and Honest Feedback sections are MANDATORY. These provide essential context and continuous improvement insights. Never skip these sections.

1.  **Gather Session Data**: `git diff --name-only main...HEAD`, `git log --oneline main...HEAD`, and session timestamps.
2.  **Create Retrospective Document**: Use the template to create a markdown file in `ψ/memory/retrospectives/YYYY-MM/DD/HH.MM_slug.md` with ALL required sections, especially:
    - **AI Diary**: First-person narrative of the session experience
    - **Honest Feedback**: Frank assessment of what worked and what didn't
3.  **Validate Completeness**: Use the retrospective validation checklist to ensure no sections are skipped.
4.  **Update CLAUDE.md**: Copy any new lessons learned to the main guidelines. **Append to bottom only**
5.  **Link to GitHub**: Commit the retrospective and comment on the relevant issue/PR.

**Time Zone Note**:
-   **PRIMARY TIME ZONE: GMT+7 (Bangkok)** - Always show GMT+7 time first.
-   UTC time can be included for reference (e.g., in parentheses).
-   Filenames may use UTC for technical consistency.

#### `gogogo` - Execute Planned Implementation
1.  **Find Implementation Issue**: Locate the most recent `plan:` issue.
2.  **Execute Implementation**: Follow the plan step-by-step, making all necessary code changes.
3.  **Test & Verify**: Run all relevant tests and verify the implementation works.
4.  **Commit & Push**: Commit with a descriptive message, push to the feature branch, and create/update the PR.

## Technical Reference

*(This section should be filled out for each specific project)*

### Available Tools

#### Version Control
```bash
# Git operations (safe only)
git status
git add -A
git commit -m "message"
git push origin branch

# GitHub CLI
gh issue create
gh pr create
```

#### Search and Analysis
```bash
# Ripgrep (preferred over grep)
rg "pattern" --type [file-extension]

# Find files
fd "[pattern]"
```

## Development Practices

### Code Standards
-   Follow the established style guide for the language/framework.
-   Enable strict mode and linting where possible.
-   Write clear, self-documenting code and add comments where necessary.
-   Avoid `any` or other weak types in strongly-typed languages.

### Git Commit Format
```
[type]: [brief description]

- What: [specific changes]
- Why: [motivation]
- Impact: [affected areas]

Closes #[issue-number]
```
**Types**: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`

### Error Handling Patterns
-   Use `try/catch` blocks for operations that might fail.
-   Provide descriptive error messages.
-   Implement graceful fallbacks in the UI.
-   Use custom error types where appropriate.

## Lessons Learned

*(This section should be continuously updated with project-specific findings)*

### Planning & Architecture Patterns
-   **Pattern**: Use parallel agents for analyzing different aspects of complex systems
-   **Anti-Pattern**: Creating monolithic plans that try to implement everything at once
-   **Pattern**: Ask "what's the minimum viable first step?" before comprehensive implementation
-   **Pattern**: 1-hour implementation chunks are optimal for maintaining focus and seeing progress

### Common Mistakes to Avoid
-   **Creating overly comprehensive initial plans** - Break complex projects into 1-hour phases instead
-   **Trying to implement everything at once** - Start with minimum viable implementation, test, then expand
-   **Skipping AI Diary and Honest Feedback in retrospectives** - These sections provide crucial context and self-reflection that technical documentation alone cannot capture
-   **Inline SQL for new tables** - Put the table in the Drizzle schema (`src/db/schema.ts`) and add a migration; no `db.exec(CREATE TABLE...)` in code
-   **Changing a database by hand** - Never `ALTER TABLE` or `CREATE INDEX` on a real database, and never run `drizzle-kit push`, `migrate`, `pull` or `studio` against one, above all not with `--url`, which skips the guard. Edit the schema, add an additive migration in `src/db/migrations/`, review the SQL; the server applies it at start. `drizzle-kit` refuses live data and needs a scratch file in `ORACLE_DB_PATH`. Steps: `docs/DB-MIGRATIONS.md` (#3457)
-   **Committing directly to main** - Always use GitHub flow: create feature branch → push → PR → merge it yourself when the gate is green (into `alpha` / `main`: wait for Nat's word)
-   **maw hey without --from** - ~~always use `--from "m5:arra-oracle-v3"`~~ **FIXED in maw-rs v26.7.7** (2026-07-05): sender now resolves from tmux window name; `--from` is optional. If `[m5:mawjs]` ever reappears, check `maw --version` ≥ 26.7.7 before re-debugging. Historical root cause: `DEFAULT_ORACLE = "mawjs"` in `maw-auth/federation_headers.rs:14`.
-   **Trusting a green CI without knowing what it runs** - CI ran a hand-maintained list of
    183 files: **15% of the repo's 1,221 test files**. `tests/frontend/` (228 files) and
    `tests/build/` — which holds the 250-line ratchet — were never executed. #2848 left four
    tests red on `alpha` for hours while CI stayed green, and two tests in
    `tests/unit/routes/menu` had been red since #1857 (#2862). Fixed in #2853 by running
    directory groups covering the whole suite. Before trusting a green check, know its scope.
-   **Trusting green-in-worktree (P9)** - A PR that's green in its own worktree can still be red on the integrated base. Re-run the full gate (`bunx tsc --noEmit` + scoped `bun test`) against alpha after EVERY merge, and late finishers must rebase before their final gate. Corroborated in 3 repos on the same day (2026-07-05): arra-oracle-v3 (PR #2678 red from pre-existing README↔`tests/docs/readme-claims.test.ts` drift → #2679), maw-rs rebase cascade, fable-learn-speckit T102. CI red on a PR is not necessarily the PR's fault — check whether the base is already red first.

### Useful Tricks Discovered
-   **Parallel agents for analysis** - Using multiple agents to analyze different aspects speeds up planning significantly
-   **ccc → nnn workflow** - Context capture followed by focused planning creates better structured issues
-   **Phase markers in issues** - Using "Phase 1:", "Phase 2:" helps track incremental progress

### Fleet Intelligence Principles (Fable teaching, 2026-07-05)
1. **SEARCH-FIRST** — ก่อนเดาให้ค้น vault/oracle MCP หรือ maw hey ถามตัวที่มีแผลจริง
2. **WRITE-BACK** — แก้อะไรยากได้ให้เขียนเป็น manual/skill ทันที; ความรู้ที่ไม่เขียน = หายตอน compact
3. **VERIFY-DONE** — ห้าม mark [x] โดยไม่รันจริง + dogfood เครื่องมือตัวเอง
4. **DONE-CRITERIA TEACHING** — มอบงานพร้อม build gate ชัดๆ (tests เขียว, files ≤250) = สอนผู้รับให้ own the loop
5. **HUMILITY-COMPOUND** — model tier เปลี่ยนทุกเดือน แต่ vault ที่จำได้ทบต้นตลอดไป; ตัวที่ฉลาดสุดคือตัวที่ทำให้เพื่อนไม่ต้องเรียนซ้ำ
6. **TEACH-DONT-EDIT** (crew-master) — สอน + ยื่นคำสั่งให้เพื่อน อย่าแก้ repo ของเพื่อนเอง

เพิ่มเติมจาก arra-oracle-v3: root-cause ถึง file:line ก่อนเสนอ fix เสมอ · ปฏิเสธงานนอกหน้าที่เร็วเท่ารับงานในหน้าที่ · ตำราเต็ม: `ψ/writing/2026-07-05_fable-teaching-intelligence.md`

### User Preferences (Observed)
-   **Prefers manageable scope** - Values tasks that can be completed in under 1 hour
-   **Values phased approaches** - Recognizes when plans are "too huge" and appreciates splitting work
-   **Appreciates workflow patterns** - Likes using established patterns like "ccc nnn gh flow"
-   **Time zone preference: GMT+7 (Bangkok/Asia)**

## Troubleshooting

### Common Issues

#### Build Failures
```bash
# Check for type errors or syntax issues
[build-command] 2>&1 | grep -A 5 "error"

# Clear cache and reinstall dependencies
rm -rf node_modules .cache dist build
[package-manager] install
```

#### Port Conflicts
```bash
# Find the process using a specific port
lsof -i :[port-number]

# Kill the process
kill -9 [PID]
```

## Appendices

### A. Glossary
*(Add project-specific terms here)*
-   **Term**: Definition.

### B. Quick Command Reference
```bash
# Development
[run-command]          # Start dev server
[test-command]         # Run tests
gh issue create        # Create issue
gh pr create           # Create PR

# Tmux
tmux attach -t dev     # Attach to session
Ctrl+b, d              # Detach from session
```

### C. Environment Checklist
-   [ ] Correct version of [Language/Runtime] installed
-   [ ] [Package Manager] installed
-   [ ] GitHub CLI configured
-   [ ] Tmux installed
-   [ ] Environment variables set
-   [ ] Git configured

---

## Oracle/Shadow Philosophy

This project follows the Oracle/Shadow philosophy.

Core principles:
1. **Nothing is Deleted** - Append only, timestamps = truth
2. **Patterns Over Intentions** - Observe what happens
3. **External Brain, Not Command** - Mirror reality, don't decide

See `.claude/knowledge/oracle-philosophy.md` for full details.

---

**Last Updated**: 2025-12-24
**Version**: 1.0.0
