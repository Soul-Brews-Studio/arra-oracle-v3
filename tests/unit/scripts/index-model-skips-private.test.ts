// #3383: index-model embeds every space except the private ones, and keeps private ids already in the manifest out of pruning.
import { afterEach, expect, test } from 'bun:test';
import { manifestPrivateIds, selectVectorRows } from '@/scripts/index-model-rows.ts';
import { planVectorIndex } from '@/indexer/vector-index-manifest.ts';
import { privateDb, seedDoc } from './private-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

function seeded() {
  const db = privateDb();
  seedDoc(db, 'd1', 'default'); seedDoc(db, 'l1', 'library'); seedDoc(db, 'r1', 'relic');
  return db;
}

test('selectVectorRows leaves out private spaces and keeps every other space', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  expect(selectVectorRows(seeded()).map((r) => r.id).sort()).toEqual(['d1', 'l1']);
});

test('with no private space every row is selected', () => {
  delete process.env.ORACLE_PRIVATE_SPACES;
  expect(selectVectorRows(seeded()).map((r) => r.id).sort()).toEqual(['d1', 'l1', 'r1']);
});

test('private ids in the previous manifest are not stale-pruned when passed as keepIds', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = seeded();
  const row = { chunkId: '', sourceFile: '', modelKey: 'm', contentHash: 'h', updatedAt: 1, indexedAt: 1 };
  const previous = new Map([['d1', row], ['r1', row], ['gone', row]]);
  const keep = manifestPrivateIds(db, previous);
  expect([...keep]).toEqual(['r1']);
  const docs = selectVectorRows(db).map((r) => ({ id: r.id, document: r.content, metadata: {} }));
  expect(planVectorIndex(docs, previous, 'm', { keepIds: keep }).staleIds).toEqual(['gone']);
  expect(planVectorIndex(docs, previous, 'm').staleIds.sort()).toEqual(['gone', 'r1']);
});
