/**
 * cli/ has its own tsconfig and the root `tsc --noEmit` does not include it, so its type errors sat unseen from
 * June to December 2026 (#3123). Running `tsc -p cli` here would cost ~14 s, so this pins the two places that run
 * it instead: the `build` script and the tier 1 type-check step. If either drops the cli check, this goes red.
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TIER1 } from './ci-tiers';

const ROOT = join(import.meta.dir, '..', '..');

test('the build script type-checks cli/ after the root project', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
  expect(pkg.scripts.build).toBe('tsc --noEmit && tsc --noEmit -p cli');
});

test('tier 1 runs the cli type check in its Typecheck step', () => {
  expect(TIER1).toMatch(/- name: Typecheck\n\s+run: \|[\s\S]*?\n\s+tsc --noEmit -p cli\n/);
});

test('cli/tsconfig.json inherits the root options, so cli and root agree on `@/` paths and libs', () => {
  const tsconfig = JSON.parse(readFileSync(join(ROOT, 'cli', 'tsconfig.json'), 'utf8')) as { extends?: string };
  expect(tsconfig.extends).toBe('../tsconfig.json');
});
