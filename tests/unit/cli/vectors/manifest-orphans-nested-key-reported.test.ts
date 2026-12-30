// #3388: `<model>@<x>@<space>` under a configured `<model>` is the old per-space row of a removed model `<model>@<x>`. It is
// reported under that key (and moved by `--model <model>@<x> --apply`), not dropped from the report in silence.
import { expect, test } from 'bun:test';
import { ORPHANS_TABLE, runManifestOrphans } from '@/cli/commands/vectors-manifest-orphans.ts';
import { orphanWorld } from './manifest-orphans-kit.ts';

function world() {
  const w = orphanWorld();
  w.row('m@v2@acme', 'z1');
  w.row('m@v2', 'd1'); // the removed model's own row
  return w;
}

test('dry run lists "m@v2 (not configured)" with its per-space row and its own row; m\'s own counts are unchanged', () => {
  const w = world();
  const lines: string[] = [];
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: false, env: {}, log: (l) => lines.push(l) });
  expect(report.models).toEqual([{ key: 'm', legacyKey: 2, oldTenantKey: 1 }]);
  expect(lines.find((l) => l.startsWith('m@v2 (not configured)'))).toMatch(/1 row\(s\) under a "m@v2@<space>" key, 0 under a "m@v2#tenant:<space>" key, 1 under "m@v2" itself/);
});

test('--model m@v2 --apply moves both rows to the backup table; nothing is deleted', () => {
  const w = world();
  const before = w.live().length;
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true, model: 'm@v2', env: {} });
  expect(report.models).toEqual([{ key: 'm@v2', legacyKey: 1, oldTenantKey: 0, ownKey: 1, moved: 2, configured: false }]);
  const kept = (w.db.query(`SELECT id FROM ${ORPHANS_TABLE} ORDER BY id`).all() as Array<{ id: string }>).map((r) => r.id);
  expect(kept).toEqual(['m@v2:d1', 'm@v2@acme:z1']);
  expect(w.live().length + kept.length).toBe(before);
});
