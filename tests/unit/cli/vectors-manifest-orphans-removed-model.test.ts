// #3388: orphan rows of a model key that is no longer configured are reported, and moved only when --model names that key.
import { expect, test } from 'bun:test';
import { runManifestOrphans } from '@/cli/commands/vectors-manifest-orphans.ts';
import { orphanWorld } from './vectors/manifest-orphans-kit.ts';

test('a removed model\'s orphan rows are counted in the output and left alone, with or without --apply', () => {
  const w = orphanWorld();
  w.row('other#tenant:acme', 'a2');
  w.row('gone', 'd1'); // plain rows of a removed model are not an orphan kind: not reported
  const before = w.live();
  const lines: string[] = [];
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: false, log: (l) => lines.push(l) });
  expect(report.models.map((m) => m.key)).toEqual(['m']);
  expect(lines.find((l) => l.startsWith('other (not configured)'))).toMatch(/1 row\(s\) under a "other@<space>" key, 1 under a "other#tenant:<space>" key/);
  expect(lines.join('\n')).not.toContain('gone');
  runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true });
  expect(w.live()).toEqual(before.filter((id) => !id.startsWith('m@') && !id.startsWith('m#tenant:')));
});

test('--model <removed key> --apply moves that key\'s orphan rows and nothing else', () => {
  const w = orphanWorld();
  w.row('other#tenant:acme', 'a2');
  const before = w.live();
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true, model: 'other' });
  expect(report.models).toEqual([{ key: 'other', legacyKey: 1, oldTenantKey: 1, moved: 2, configured: false }]);
  expect(w.live()).toEqual(before.filter((id) => !id.startsWith('other')));
  expect(runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: false, model: 'nope' }).refused).toBeDefined();
});
