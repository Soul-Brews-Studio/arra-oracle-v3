// #3388: --apply MOVES the orphan rows to vector_index_manifest_orphans; live rows stay; a second run finds nothing.
import { expect, test } from 'bun:test';
import { runManifestOrphans } from '@/cli/commands/vectors-manifest-orphans.ts';
import { orphanWorld } from './vectors/manifest-orphans-kit.ts';

test('apply moves three rows, keeps the live ones and the other model, and loses nothing', () => {
  const w = orphanWorld();
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true });
  expect(report.models[0].moved).toBe(3);
  expect(w.live()).toEqual(['m#space:acme:a1', 'm:a1', 'm:a1:entity:x', 'm:d1', 'other@acme:a1']);
  const saved = w.db.query('SELECT id, reason FROM vector_index_manifest_orphans ORDER BY id').all() as Array<{ id: string; reason: string }>;
  expect(saved.map((r) => r.id)).toEqual(['m#tenant:acme:a1', 'm@acme:a1', 'm@acme:a2']);
  expect(saved.every((r) => r.reason.length > 0)).toBe(true);
});

test('a second apply finds nothing and keeps the backup', () => {
  const w = orphanWorld();
  runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true });
  const again = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true });
  expect(again.models).toEqual([{ key: 'm', legacyKey: 0, oldTenantKey: 0, moved: 0 }]);
  expect((w.db.query('SELECT COUNT(*) AS n FROM vector_index_manifest_orphans').get() as { n: number }).n).toBe(3);
});

test('a configured model whose key is "m@v2" is not read as a space of "m"', () => {
  const w = orphanWorld();
  w.row('m@v2', 'd1');
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m', 'm@v2'], apply: true });
  expect(report.models.find((m) => m.key === 'm')?.moved).toBe(3);
  expect(w.live()).toContain('m@v2:d1');
});
