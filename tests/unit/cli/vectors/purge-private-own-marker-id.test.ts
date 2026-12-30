// A private note whose OWN id holds `:entity:`: purge-private finds its entity vectors too.
import { afterEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { privateDb, seedDoc } from '@tests/unit/scripts/private-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('its entity vector goes, and one whose id has too many parts to say whose it is; the open note\'s stays', async () => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic' });
  const db = privateDb(), path = join(tempDir('purge-marker-'), 'vectors.db');
  seedDoc(db, 'd1', 'default'); seedDoc(db, 'a:entity:b', 'relic');
  const open = (collection: string) => new SqliteVecAdapter(collection, path, { name: 'u', dimensions: 3, async embed(t) { return t.map(() => [1, 0, 0]); } });
  const doc = (id: string) => ({ id, document: id, metadata: {} });
  await open('c').addDocuments(['d1', 'a:entity:b'].map(doc));
  await open('c_entities').addDocuments(['d1:entity:k', 'a:entity:b:entity:k', `d1${':entity:k'.repeat(17)}`].map(doc));
  await runPurgePrivate({ sqlite: db, models: { m: { collection: 'c', model: 'x' } } as never, createStore: ((p: { collection: string }) => open(p.collection)) as never, apply: true });
  const left = open('c_entities'); await left.connect();
  expect((await left.getAllMetadata()).ids).toEqual(['d1:entity:k']);
  await left.close(); db.close();
});
