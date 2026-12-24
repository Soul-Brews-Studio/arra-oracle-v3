// #3388: `vectors manifest-orphans` without --apply only counts, per model and kind; the manifest is untouched.
import { expect, test } from 'bun:test';
import { runManifestOrphans } from '@/cli/commands/vectors-manifest-orphans.ts';
import { orphanWorld } from './vectors/manifest-orphans-kit.ts';

test('dry run counts the legacy-key rows and the #tenant: rows and changes nothing', () => {
  const w = orphanWorld();
  const before = w.live();
  const lines: string[] = [];
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: false, log: (l) => lines.push(l) });
  expect(report.applied).toBe(false);
  expect(report.models).toEqual([{ key: 'm', legacyKey: 2, oldTenantKey: 1 }]);
  expect(w.live()).toEqual(before);
  expect(w.db.query("SELECT name FROM sqlite_master WHERE name = 'vector_index_manifest_orphans'").get()).toBeNull();
  expect(lines.join('\n')).toContain('--apply');
});

test('--model limits the run; an unknown model is refused', () => {
  const w = orphanWorld();
  expect(runManifestOrphans({ sqlite: w.db, modelKeys: ['m', 'zzz'], apply: false, model: 'zzz' }).models).toEqual([{ key: 'zzz', legacyKey: 0, oldTenantKey: 0 }]);
  expect(runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: false, model: 'nope' }).refused).toBeDefined();
});
