// #3388: a document a plugin tags for a private space is not written (#3383); the drop is no longer silent: one warning with
// the plugin's name and the count, and no id or text of the document.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const saved = process.env.ORACLE_PRIVATE_SPACES;
const written: string[] = [];
beforeAll(async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  env = await openSdkTestDb();
  setHostVectorBackend({
    models: () => ({ m: { collection: 'c', model: 'm' } }) as never,
    store: async () => ({ query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }), addDocuments: async (docs: Array<{ id: string }>) => { written.push(...docs.map((d) => d.id)); }, getMetadataByIds: async () => ({ ids: [], metadatas: [] }) }) as never,
    embedder: (() => { throw new Error('unused'); }) as never,
  });
});
afterAll(() => {
  setHostVectorBackend(null);
  env.close();
  if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved;
});

test('two of three documents are tagged relic: one is written, one warning counts the two', async () => {
  const warn = console.warn;
  const lines: string[] = [];
  console.warn = (...args: unknown[]) => { lines.push(args.join(' ')); };
  try {
    await (await createHostVector('tagger', true).connect('m')).addDocuments([
      { id: 'memory:open', document: 'open text', metadata: {} },
      { id: 'memory:p1', document: 'hidden one', metadata: { tenant_id: 'relic' } },
      { id: 'memory:p2', document: 'hidden two', metadata: { tenant: 'Relic' } },
    ]);
  } finally { console.warn = warn; }
  expect(written).toEqual(['memory:open']);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain('tagger: 2 document(s) tagged for a private space were not written');
  expect(lines[0]).not.toMatch(/memory:p|hidden/);
});
