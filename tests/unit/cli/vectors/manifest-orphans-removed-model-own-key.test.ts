// #3388: a removed model whose key holds an `@` (`embed@v2`) is not a space's old row: it is counted apart, under its full key,
// and moved to the backup table only when --model names that full key.
import { expect, test } from 'bun:test';
import { ORPHANS_TABLE, runManifestOrphans } from '@/cli/commands/vectors-manifest-orphans.ts';
import { orphanWorld } from './manifest-orphans-kit.ts';

function world() {
  const w = orphanWorld();
  w.row('embed@v2', 'd1'); w.row('embed@v2', 'a1'); // a removed model's own rows: `v2` is no space
  w.row('embed@v2@acme', 'a1');                     // that model's old per-space row
  w.row('m@v3', 'd1');                              // `m` is configured, `m@v3` was a model of its own
  return w;
}

test('dry run: the own-key rows are reported under the full key, not as "<model>@<space>" rows of a shorter key', () => {
  const w = world();
  const lines: string[] = [];
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: false, log: (l) => lines.push(l) });
  expect(report.models).toEqual([{ key: 'm', legacyKey: 2, oldTenantKey: 1 }]); // m@v3 is not one of m's spaces
  expect(lines.find((l) => l.startsWith('embed@v2 (not configured)'))).toMatch(/1 row\(s\) under a "embed@v2@<space>" key, 0 under a "embed@v2#tenant:<space>" key, 2 under "embed@v2" itself/);
  expect(lines.find((l) => l.startsWith('m@v3 (not configured)'))).toMatch(/1 under "m@v3" itself/);
  expect(lines.some((l) => l.startsWith('embed (not configured)'))).toBe(false);
});

test('--apply without --model leaves them; --model <full key> --apply moves them to the backup table with their own reason', () => {
  const w = world();
  runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true });
  expect(w.live().filter((id) => id.startsWith('embed@v2') || id.startsWith('m@v3'))).toEqual(['embed@v2:a1', 'embed@v2:d1', 'embed@v2@acme:a1', 'm@v3:d1']);
  const report = runManifestOrphans({ sqlite: w.db, modelKeys: ['m'], apply: true, model: 'embed@v2' });
  expect(report.models).toEqual([{ key: 'embed@v2', legacyKey: 1, oldTenantKey: 0, ownKey: 2, moved: 3, configured: false }]);
  expect(w.live().filter((id) => id.startsWith('embed@v2'))).toEqual([]);
  const kept = w.db.query(`SELECT id, reason FROM ${ORPHANS_TABLE} WHERE model_key LIKE 'embed@v2%' ORDER BY id`).all() as Array<{ id: string; reason: string }>;
  expect(kept.map((r) => r.id)).toEqual(['embed@v2:a1', 'embed@v2:d1', 'embed@v2@acme:a1']);
  expect(kept[0].reason).toMatch(/own rows of a removed model/);
  expect(kept[2].reason).toMatch(/legacy model@space key/);
  expect(w.live()).toContain('m@v3:d1');
});
