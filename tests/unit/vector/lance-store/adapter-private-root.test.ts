// The general LanceDB adapter takes its folder from the vector config, so it refuses a private space's folder itself, however
// the path is spelled (#3436).
import { afterAll, expect, test } from 'bun:test';
import * as lancedb from '@lancedb/lancedb';
import fs from 'node:fs';
import path from 'node:path';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const data = tempDir('adapter-private-'), before = process.env.ORACLE_DATA_DIR;
process.env.ORACLE_DATA_DIR = data;
afterAll(() => { if (before === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = before; });

const root = path.join(data, 'private-vectors'), space = path.join(root, 'relic'), staged = path.join(data, 'private-restore', 'relic.partial');
for (const dir of [space, staged]) {
  fs.mkdirSync(dir, { recursive: true });
  const db = await lancedb.connect(dir);
  (await db.createTable('private_docs', [{ id: 'made-up-note', metadata: '{}', vector: [1, 0] }])).close();
  db.close();
}
const outside = tempDir('adapter-elsewhere-');
fs.symlinkSync(space, path.join(outside, 'link'));
fs.symlinkSync(root, path.join(outside, 'root-link'));
fs.symlinkSync(path.join(root, 'cedar'), path.join(outside, 'dangling'));
fs.mkdirSync(path.join(outside, 'holder'));
fs.symlinkSync(path.join(space, 'private_docs.lance'), path.join(outside, 'holder', 'private_docs.lance'));
const embedder = { name: 'made-up', dimensions: 2, embed: async (texts: string[]) => texts.map(() => [1, 0]) };

const WAYS: Array<[string, string, string?]> = [
  ['the folder itself', space],
  ['another case', path.join(data, 'PRIVATE-Vectors', 'relic')],
  ['through ..', `${data}/lancedb/../private-vectors/relic`],
  ['a link', path.join(outside, 'link')],
  ['a link to the root', path.join(outside, 'root-link', 'relic')],
  ['.. after a link', `${outside}/link/../relic`],
  ['a link to a folder not made yet', path.join(outside, 'dangling')],
  ['a file address', `file://${space}`],
  ['a table that is a link', path.join(outside, 'holder')],
  ['a collection that names the way', data, 'private-vectors/relic/private_docs'],
  ['a restore staging folder', staged],
];

test.each(WAYS)('%s is refused, by every call', async (_way, dir, collection = 'private_docs') => {
  const store = new LanceDBAdapter(collection, dir, embedder);
  for (const call of [
    () => store.connect(), () => store.getStatsStrict(), () => store.ensureCollection(), () => store.query('made up'),
    () => store.getMetadataByIds(['made-up-note']), () => store.deleteDocuments(['made-up-note']),
    () => store.addDocuments([{ id: 'other', document: 'made up', metadata: {} }]),
  ]) await expect(call()).rejects.toThrow('not safe to open');
  expect(fs.existsSync(path.join(root, 'cedar'))).toBe(false);
});

test('a folder elsewhere opens', async () => {
  const store = new LanceDBAdapter('shared_docs', path.join(outside, 'shared'), embedder);
  await store.ensureCollection(); // no write: its background cleanup can outlive the test and crash bun
  expect((await store.getStatsStrict()).count).toBe(0);
  await store.close();
});
