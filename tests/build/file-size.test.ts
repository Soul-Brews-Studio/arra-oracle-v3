/**
 * The ≤250-line rule, enforced.
 *
 * CLAUDE.md states it as a hard project constraint and every PR asserts
 * compliance, but nothing measured it — 22 tracked files were already over when
 * this test was written, `src/server/handlers.ts` at 844 (3.4×). See #2833.
 *
 * This is a RATCHET, not a cleanup. The current offenders are listed below with
 * their counts so the suite lands green; a new violation, or an existing file
 * growing further, goes red. Landing it red would have got it disabled, which is
 * worse than not having it at all.
 *
 * To fix a file: split it, then lower or delete its entry here. The list only
 * ever shrinks — that is enforced too.
 */
import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LIMIT = 250;
const REPO_ROOT = join(import.meta.dir, '..', '..');

/**
 * Known offenders at alpha 9d4ca2f2 (2026-07-25), with the count at that commit.
 * A file may not exceed its recorded count — shrinking is always allowed.
 */
const GRANDFATHERED: Record<string, number> = {
  'src/server/handlers.ts': 844,
  'src/drizzle-migration.test.ts': 673,
  'src/vector/__tests__/adapters.test.ts': 615,
  'src/chroma-mcp.ts': 494,
  'cli/src/commands/plugins-install.ts': 395,
  'src/tools/trace.ts': 360,
  'src/tools/schedule.ts': 345,
  'src/tools/forum.ts': 332,
  'src/vector/adapters/cloudflare-vectorize.ts': 324,
  'src/tools/learn.ts': 324,
  'cli/src/cli.ts': 286,
  'src/vector/__tests__/benchmark.ts': 278,
  // Old Studio, moved in from ui-oracle apps/studio @3fcf538 on 2026-12-06. Debt carried in,
  // not written here: these may only shrink.
  'frontend/src/pages/Map.tsx': 1427,
  'frontend/src/pages/Graph.tsx': 1334,
  'frontend/src/pages/Graph3D.tsx': 1237,
  'frontend/src/pages/Traces.tsx': 934,
  'frontend/src/pages/Pulse.tsx': 711,
  'frontend/src/pages/DocDetail.tsx': 432,
  'frontend/src/pages/Playground.tsx': 428,
  'frontend/src/api/oracle.ts': 419,
  'frontend/src/pages/Debug.tsx': 368,
  'frontend/src/pages/Overview.tsx': 344,
  'frontend/src/pages/Activity.tsx': 308,
  'frontend/src/pages/Settings.tsx': 303,
  'frontend/src/hooks/useHandTracking.ts': 279,
  'frontend/shared-ui/src/components/AppHeader/AppHeader.tsx': 277,
  'frontend/src/pages/Compare.tsx': 270,
};

/**
 * Tracked files PLUS untracked-but-not-ignored ones.
 *
 * A plain `git ls-files` misses a file you have written but not staged yet, so
 * the check would stay green locally and only fail in CI. Verified: a 260-line
 * probe file passed until `--others --exclude-standard` was added.
 */
function candidateSources(): string[] {
  const out = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '*.ts', '*.tsx'],
    { cwd: REPO_ROOT, encoding: 'utf-8' },
  );
  return [...new Set(out.split('\n').filter(Boolean))];
}

function lineCount(relative: string): number {
  return readFileSync(join(REPO_ROOT, relative), 'utf-8').split('\n').length - 1;
}

const files = candidateSources();

describe('file size rule', () => {
  test('the rule is still documented, so this test still has a mandate', () => {
    const claude = readFileSync(join(REPO_ROOT, 'CLAUDE.md'), 'utf-8');
    expect(claude).toContain('250 lines per file');
  });

  test('no NEW file exceeds 250 lines', () => {
    const violations = files
      .filter((f) => !(f in GRANDFATHERED))
      .filter((f) => existsSync(join(REPO_ROOT, f)))
      .map((f) => ({ file: f, lines: lineCount(f) }))
      .filter((entry) => entry.lines > LIMIT)
      .map((entry) => `${entry.file} (${entry.lines})`);

    // If this fails: split the file. Do not add it to GRANDFATHERED —
    // that list is for debt that predates the rule being enforced.
    expect(violations).toEqual([]);
  });

  test('no grandfathered file has grown', () => {
    const grown = Object.entries(GRANDFATHERED)
      .filter(([file]) => existsSync(join(REPO_ROOT, file)))
      .map(([file, allowed]) => ({ file, allowed, actual: lineCount(file) }))
      .filter((entry) => entry.actual > entry.allowed)
      .map((entry) => `${entry.file}: ${entry.actual} > ${entry.allowed}`);

    expect(grown).toEqual([]);
  });

  test('the allow-list contains no file that is already compliant or gone', () => {
    // Keeps the ratchet honest: once a file is split or deleted, its entry must
    // go, so the list is always an accurate picture of remaining debt.
    const stale = Object.keys(GRANDFATHERED)
      .map((file) => {
        if (!existsSync(join(REPO_ROOT, file))) return `${file} (deleted)`;
        const actual = lineCount(file);
        return actual <= LIMIT ? `${file} (now ${actual}, compliant)` : '';
      })
      .filter(Boolean);

    expect(stale).toEqual([]);
  });
});
