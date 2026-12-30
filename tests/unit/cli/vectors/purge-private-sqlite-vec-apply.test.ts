// #3388: purge-private --apply end to end on a real sqlite-vec store (the default engine): private ids and their
// :entity: ids leave both collections, shared ids stay, manifest rows go.
import { afterAll, afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { privateDb, seedDoc, seedManifest } from '@tests/unit/scripts/private-kit.ts';

const dir = mkdtempSync(join(tmpdir(), 'purge-svec-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });
const embedder = { name: 'u', dimensions: 3, model: 'u', async embed(t: string[]) { return t.map(() => [1, 0, 0]); } };

test('--apply purges a sqlite-vec store', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = privateDb();
  seedDoc(db, 'd1', 'default'); seedDoc(db, 'r1', 'relic');
  seedManifest(db, 'm', 'd1'); seedManifest(db, 'm', 'r1');
  const path = join(dir, 'vectors.db');
  const doc = (id: string) => ({ id, document: id, metadata: {} });
  await new SqliteVecAdapter('c', path, embedder).addDocuments(['d1', 'r1'].map(doc));
  await new SqliteVecAdapter('c_entities', path, embedder).addDocuments(['d1:entity:a', 'r1:entity:a'].map(doc));
  const createStore = (p: { collection: string }) => new SqliteVecAdapter(p.collection, path, embedder);
  const report = await runPurgePrivate({ sqlite: db, models: { m: { collection: 'c', model: 'x' } } as never, createStore: createStore as never, apply: true });
  expect(report.refused).toBeUndefined();
  expect(report.models[0].deleted).toBe(2);
  const main = new SqliteVecAdapter('c', path, embedder); const ent = new SqliteVecAdapter('c_entities', path, embedder);
  await main.connect(); await ent.connect();
  expect((await main.getAllMetadata()).ids).toEqual(['d1']);
  expect((await ent.getAllMetadata()).ids).toEqual(['d1:entity:a']);
  await main.close(); await ent.close();
  expect((db.query('SELECT chunk_id FROM vector_index_manifest').all() as Array<{ chunk_id: string }>).map((r) => r.chunk_id)).toEqual(['d1']);
});
