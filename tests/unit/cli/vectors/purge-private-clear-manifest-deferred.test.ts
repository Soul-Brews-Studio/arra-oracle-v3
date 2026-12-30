// #3388: --clear-manifest moves nothing while planning. A later refusal leaves every manifest row where it was,
// and a transient count error on a store that has rows cannot make it look empty.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { privateDb, seedDoc, seedManifest, fakeStore } from '@tests/unit/scripts/private-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });
const manifest = (db: any) => (db.query('SELECT count(*) AS n FROM vector_index_manifest').get() as { n: number }).n;

test('a later model that refuses leaves an earlier model manifest untouched', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = privateDb();
  seedDoc(db, 'r1', 'relic');
  seedManifest(db, 'A', 'r1'); seedManifest(db, 'B', 'r1');
  const stores: Record<string, any> = {
    ca: fakeStore([]), ca_entities: fakeStore([]),
    cb: fakeStore(['r1'], false), cb_entities: fakeStore([], false), // B holds a private id and cannot delete
  };
  // A: empty store, manifest rows (would be cleared). B: refuses at the deleteDocuments check.
  const r = await runPurgePrivate({
    sqlite: db, apply: true, clearManifest: true,
    models: { A: { collection: 'ca', model: 'x' }, B: { collection: 'cb', model: 'x' } } as never,
    createStore: ((p: { collection: string }) => stores[p.collection]) as never,
  });
  expect(r.refused).toContain('B:');
  expect(r.cleared).toBeUndefined();
  expect(manifest(db)).toBe(2);
});

test('a count error after the listing does not read as an empty store', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = privateDb();
  seedDoc(db, 'r1', 'relic'); seedManifest(db, 'm', 'r1');
  const main = fakeStore(['r1']); const entity = fakeStore([]);
  let calls = 0;
  (main as any).getStats = async () => ({ count: 0 }); // the lenient read of a busy store
  (main as any).getStatsStrict = async () => { if (++calls > 1) throw new Error('database is locked'); return { count: 1 }; };
  const stores: Record<string, any> = { c: main, c_entities: entity };
  await expect(runPurgePrivate({
    sqlite: db, apply: true, clearManifest: true, models: { m: { collection: 'c', model: 'x' } } as never,
    createStore: ((p: { collection: string }) => stores[p.collection]) as never,
  })).rejects.toThrow('locked');
  expect(manifest(db)).toBe(1);
});
