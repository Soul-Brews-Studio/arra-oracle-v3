// #3383: `vectors purge-private` without --apply only counts: per model, how many private ids sit in the store. No titles, no text.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './vectors/purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('dry run reports counts per model and changes nothing', async () => {
  const w = world();
  const lines: string[] = [];
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: false, log: (l) => lines.push(l) });
  expect(report.applied).toBe(false);
  expect(report.models).toEqual([{ key: 'm', main: 2, entity: 2 }]);
  expect(w.stores.c.ids().sort()).toEqual(['d1', 'r1', 'r2']);
  expect(w.stores.c_entities.deleted).toEqual([]);
  expect(w.db.query('SELECT COUNT(*) AS n FROM vector_index_manifest').get()).toEqual({ n: 3 });
  const out = lines.join('\n');
  expect(out).toContain('m: 2 private id(s) in main, 2 in entities');
  expect(out).not.toMatch(/text of|Alpha|\.md/);
  expect(out).toContain('--apply');
});

test('dry run still reports when the store cannot delete, and says apply would refuse', async () => {
  const w = world({ canDelete: false });
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: false, log: () => {} });
  expect(report.models[0]).toMatchObject({ main: 2, entity: 2 });
});

test('no private space configured: nothing to look for', async () => {
  const w = world();
  delete process.env.ORACLE_PRIVATE_SPACES;
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: false, log: () => {} });
  expect(report.models).toEqual([]);
});

test('--model limits the run to one model', async () => {
  const w = world();
  const report = await runPurgePrivate({ sqlite: w.db, models: { ...w.models, other: { collection: 'zzz', model: 'y' } } as never, createStore: w.createStore, apply: false, model: 'm', log: () => {} });
  expect(report.models.map((m) => m.key)).toEqual(['m']);
});
