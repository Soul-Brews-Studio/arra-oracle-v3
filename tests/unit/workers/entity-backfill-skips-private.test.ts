// #3383: the entity backfill repairs a private space's links (SQL only) but never writes its sidecar vectors.
import { afterEach, expect, test } from 'bun:test';
import { runEntityBackfillSweep } from '@/workers/entity-backfill.ts';
import { fakeStore, privateDb, seedDoc } from '../scripts/private-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });
const models = () => ({ m: { collection: 'c', model: 'x' } });

async function sweep(tenantId?: string) {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = privateDb();
  seedDoc(db, 'd1', 'default'); seedDoc(db, 'r1', 'relic');
  const stores = new Map<string, ReturnType<typeof fakeStore>>();
  const createStore = (p: { collection: string }) => stores.get(p.collection) ?? (stores.set(p.collection, fakeStore()), stores.get(p.collection)!);
  const result = await runEntityBackfillSweep(db, { env: { ORACLE_ENTITY_BACKFILL: '1' }, tenantId, models, createStore: createStore as never });
  return { result, db, stores };
}
const linked = (db: ReturnType<typeof privateDb>) => db.query('SELECT DISTINCT document_id FROM oracle_entity_links').all().map((r: any) => r.document_id);

test('a run with no tenant repairs links for both but writes sidecar vectors for default only', async () => {
  const { db, stores } = await sweep();
  expect(linked(db).sort()).toEqual(['d1', 'r1']);
  const ids = [...stores.values()].flatMap((s) => s.ids());
  expect(ids.length).toBeGreaterThan(0);
  expect(ids.every((id) => id.startsWith('d1'))).toBe(true);
});

test('a run for the private tenant repairs its links and writes no vector', async () => {
  const { result, db, stores } = await sweep('relic');
  expect(result.applied.docsRepaired).toBe(1);
  expect(linked(db)).toEqual(['r1']);
  expect([...stores.values()].flatMap((s) => s.ids())).toEqual([]);
});
