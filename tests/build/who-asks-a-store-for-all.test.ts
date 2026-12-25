// Of a vector store, `query`, `queryById`, `queryByVector` and `getAllEmbeddings` leave out the old vectors of removed copies, and show beside a vector what the note says
// now (src/vector/removed-copies.ts). The calls below give all there is, with what was stored beside it: they are for the server's own work, and none of these files hands
// an id, a text or metadata of theirs to a caller. A route, a tool or a host call that needs one asks with the first four.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '../..'), ALL = /\b(getAllMetadata|getMetadataByIds|getDocumentsByIds|listIdsByPrefix)\b|\bwholeStore\b.*shared-vector-guard/;
const WHY: Record<string, string> = {
  'src/cli/commands/vectors-purge-private.ts': 'takes the old ones out; says numbers',
  'src/indexer/vector-index-verify.ts': 'after a run of the index: which of the ids it was given are missing',
  'src/own/mend-vectors.ts': 'an arra of your own: which of the vectors on its list are not in the store; says how many notes',
  'src/plugins/sdk/vector-ownership.ts': 'whose a vector is, before a plugin writes over it; an error says how many',
  'src/plugins/sdk/vector-stored.ts': 'the same',
  'src/workers/entity-backfill.ts': 'which entity vectors are missing; says numbers',
  'src/vector/adapter.ts': 'the type', 'src/vector/adapters/lancedb.ts': 'the store', 'src/vector/adapters/sqlite-vec.ts': 'the store',
  'src/vector/removed-copies.ts': 'asks what is stored, to leave the old ones out',
};
test('only these files ask a store for what no reader gets', () => {
  const files = ['src', 'cli/src', 'tools'].flatMap((dir) => [...new Bun.Glob(`${dir}/**/*.ts`).scanSync({ cwd: ROOT })]).filter((file) => !file.includes('node_modules'));
  expect(files.length).toBeGreaterThan(1000);
  expect(files.filter((file) => ALL.test(readFileSync(path.join(ROOT, file), 'utf-8'))).sort()).toEqual(Object.keys(WHY).sort());
});
