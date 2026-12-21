// A temp world for `vectors purge-private`: one model, a main collection and an entity collection, private and shared docs.
import { privateDb, seedDoc, seedManifest, seedJob, fakeStore } from '@tests/unit/scripts/private-kit.ts';

export function world(opts: { canDelete?: boolean } = {}) {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = privateDb();
  seedDoc(db, 'd1', 'default'); seedDoc(db, 'r1', 'relic'); seedDoc(db, 'r2', 'relic');
  for (const id of ['d1', 'r1', 'r2']) seedManifest(db, 'm', id);
  seedJob(db, 'j1', 'r1', 'm'); seedJob(db, 'j2', 'd1', 'm'); seedJob(db, 'j3', 'r2', 'm', 'done');
  const canDelete = opts.canDelete ?? true;
  const stores: Record<string, ReturnType<typeof fakeStore>> = {
    c: fakeStore(['d1', 'r1', 'r2'], canDelete),
    c_entities: fakeStore(['d1:entity:a', 'r1:entity:a', 'r1:entity:b'], canDelete),
  };
  const createStore = (p: { collection: string }) => stores[p.collection] as never;
  const models = { m: { collection: 'c', model: 'x' } } as never;
  return { db, stores, createStore, models };
}
