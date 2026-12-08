/**
 * Every test directory a CI loop lists must exist and hold test files.
 *
 * `bun test --isolate <dir>` exits 1 with "no test files" for a directory that is gone, and CI's loop
 * (set -e) fails the whole job. The forum and the watcher moved to plugins on 2026-12-08, taking
 * `tests/forum/` and `tests/services/` with them, and `test.yml` still listed both: 2 of 37 groups red
 * for a reason no test noticed. `ci-covers-the-suite.test.ts` checks the other direction (every
 * directory with tests is listed); this one checks that every listed directory is real.
 */
import { describe, expect, test } from 'bun:test';
import { ROOT, tier1Entries, tier2Entries } from './ci-tiers';

/** Tracked or not-yet-committed files, ignored ones left out: the same view a developer's local run has. */
function testFiles(): string[] {
  const proc = Bun.spawnSync(['git', '-C', ROOT, 'ls-files', '--cached', '--others', '--exclude-standard'], { stdout: 'pipe' });
  return new TextDecoder().decode(proc.stdout).split('\n').filter((file) => /\.(test|spec)\.tsx?$/.test(file) && !file.startsWith('agents/'));
}

describe.each([['test.yml', tier1Entries], ['nightly.yml', tier2Entries]] as const)('%s loop', (_name, entries) => {
  test('lists at least one group', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  test('every listed directory holds test files', () => {
    const files = testFiles();
    const empty = entries.filter((entry) => !files.some((file) => file.startsWith(entry.endsWith('/') ? entry : `${entry}/`)));
    // If this fails: a feature moved out and its tests went with it. Remove the entry from the loop in the workflow.
    expect(empty, `listed in the loop but no test files under: ${empty.join(', ')}`).toEqual([]);
  });
});
