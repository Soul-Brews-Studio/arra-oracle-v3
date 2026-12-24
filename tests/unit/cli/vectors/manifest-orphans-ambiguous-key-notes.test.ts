// #3388: `<model>@<x>` can be a space's old row or a model key of its own, and the name cannot say which. The output says how
// each such key was read, both ways, so an operator sees it before --apply.
import { expect, test } from 'bun:test';
import { runManifestOrphans } from '@/cli/commands/vectors-manifest-orphans.ts';
import { orphanWorld } from './manifest-orphans-kit.ts';

const run = (w: ReturnType<typeof orphanWorld>, extra: { model?: string } = {}) => {
  const lines: string[] = [];
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: false, env: {}, log: (l) => lines.push(l), ...extra });
  return { lines, report };
};

test('a key read as a space\'s old rows is named, with its count and the other reading', () => {
  const w = orphanWorld();
  w.db.prepare('INSERT INTO oracle_documents VALUES (?, ?)').run('v1', 'v2'); // a space called v2
  w.row('m@v2', 'd1');
  const { lines } = run(w);
  expect(lines).toContain('  note: "m@v2" (1 row(s)) is read as space "v2"\'s old rows of "m"; if "m@v2" was a model key of its own, they are that model\'s rows');
  expect(lines).toContain('  note: "m@acme" (2 row(s)) is read as space "acme"\'s old rows of "m"; if "m@acme" was a model key of its own, they are that model\'s rows');
});

test('a key whose tail is no known space is not called "not a space\'s": it may be a space with no row left', () => {
  const w = orphanWorld();
  w.row('m@goneco', 'g1');
  const { lines, report } = run(w);
  expect(report.models).toEqual([{ key: 'm', legacyKey: 2, oldTenantKey: 1 }]);
  const line = lines.find((l) => l.startsWith('m@goneco (not configured)')) ?? '';
  expect(line).toContain('1 under "m@goneco" itself (read as a removed model\'s own key: no space "goneco" is known here; if that was a space with no row left, these are its old rows)');
  expect(line).not.toContain("not a space's");
});
