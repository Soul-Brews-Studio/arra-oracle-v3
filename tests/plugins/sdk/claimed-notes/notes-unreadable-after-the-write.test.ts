// The look after the write cannot read the notes: the vector may stay, so the log says it loudly, with no note id or space, and the job is not done.
import { expect, spyOn, test } from 'bun:test';
import type { StoredGuard } from '@/vector/adapter.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { unitEmbedder } from '../vector-write/_real-store.ts';
import { newHost, useNotes } from './_kit.ts';

const kit = useNotes();

test.each(['guarded', 'plain'] as const)('a %s store', async (kind) => {
  const { sqlite } = kit.env.dbMod, query = sqlite.query.bind(sqlite), none = { ids: [], metadatas: [] };
  let broken = false;
  sqlite.query = ((sql: string) => { // set through the lazy handle: a spy on it does not reach the connection
    if (broken && sql.includes('oracle_documents')) throw Object.assign(new Error('no row c1 of cedar'), { code: 'SQLITE_IOERR' });
    return query(sql);
  }) as never;
  const errors = spyOn(console, 'error').mockImplementation(() => {});
  const add = async () => { broken = true; };
  const store = {
    query: async () => none, getMetadataByIds: async () => none, deleteDocuments: async () => {}, addDocuments: add,
    ...(kind === 'guarded' ? { addDocumentsGuarded: async (_docs: unknown, guard: StoredGuard) => { guard(() => none); await add(); } } : {}),
  };
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => store as never, embedder: () => unitEmbedder });
  try {
    kit.note('c1', 'cedar'); kit.job('j1', 'c1');
    const host = newHost();
    await host.indexing!.claim('m');
    const said = await (await host.vector!.connect('m')).addDocuments([{ id: 'c1', document: 'words', metadata: {} }]).then(() => 'fine', (e: Error) => e.message);
    const logged = errors.mock.calls.map((call) => call.join(' '));
    expect(said).toContain('could not be read after the write');
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain('could NOT be read after a write (SQLITE_IOERR): 1 vector(s)');
    expect(said + logged[0]).not.toMatch(/c1|cedar|words/);
  } finally { sqlite.query = query as never; errors.mockRestore(); }
});
