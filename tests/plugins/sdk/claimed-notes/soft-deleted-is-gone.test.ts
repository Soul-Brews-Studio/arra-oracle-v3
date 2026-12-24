// DELETE /api/learn/:id keeps the note's row, marked, and takes its job, text and search row. For a worker that claimed before, the note is gone.
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { removeNoteRows } from '@/indexer/remove-documents.ts';
import type { StoredGuard } from '@/vector/adapter.ts';
import { noteDeleted } from '@/plugins/sdk/claimed-notes.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { softDeleteLearning } from '@/routes/learn/crud.ts';
import { realStore, unitEmbedder } from '../vector-write/_real-store.ts';
import { newHost, useNotes } from './_kit.ts';

const kit = useNotes();
const embed = unitEmbedder.embed;
afterEach(() => { unitEmbedder.embed = embed; });
const softDelete = (id: string) => { if (softDeleteLearning(id).status !== 200) throw new Error('not deleted'); };
const write = async (host: ReturnType<typeof newHost>, id = 'd1') => (await host.vector!.connect('m')).addDocuments([{ id, document: 'words of d1', metadata: {} }]);
async function claimed(id = 'd1') {
  kit.note(id, 'default'); kit.job('j1', id);
  const host = newHost();
  await host.indexing!.claim('m');
  return host;
}
/** `during` runs when the rows are in and the write is not done yet; a guarded store has no such moment in this process, another process has. */
function store(kind: 'guarded' | 'plain', during: () => void) {
  const held = new Set<string>(), none = { ids: [], metadatas: [] };
  const add = async (docs: Array<{ id: string }>) => { for (const { id } of docs) held.add(id); during(); };
  const it = {
    query: async () => none, getMetadataByIds: async () => none, addDocuments: add,
    deleteDocuments: async (ids: string[]) => { for (const id of ids) held.delete(id); },
    ...(kind === 'guarded' ? { addDocumentsGuarded: async (docs: Array<{ id: string }>, guard: StoredGuard) => { guard(() => none); await add(docs); } } : {}),
  };
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => it as never, embedder: () => unitEmbedder });
  return held;
}

test.each(['sqlite-vec', 'lancedb'] as const)('the real %s: deleted before the write, or while the text is embedded: nothing is stored', async (kind) => {
  const real = await realStore(kind);
  await real.connect(); await real.ensureCollection();
  const host = await claimed();
  softDelete('d1');
  expect(await host.indexing!.docText('d1')).toBeNull();
  await expect(write(host)).rejects.toThrow('the note went');
  const second = await claimed('d2');
  unitEmbedder.embed = async (texts) => { softDelete('d2'); return embed(texts); };
  await expect(write(second, 'd2')).rejects.toThrow('the note went');
  expect((await real.getMetadataByIds!(['d1', 'd2'])).ids).toEqual([]);
  await real.close();
});

test.each(['guarded', 'plain'] as const)('a %s store: deleted during the write: the vector is deleted again', async (kind) => {
  const held = store(kind, () => softDelete('d1'));
  await expect(write(await claimed())).rejects.toThrow('the note went');
  expect([...held]).toEqual([]);
});

test('deleted during the write, row and all, beside a living note its id could be a part of', async () => {
  const id = 'b:entity:x';
  kit.note('b', 'default');
  const held = store('plain', () => { removeNoteRows(kit.env.dbMod.sqlite, [id]); kit.run('DELETE FROM oracle_documents WHERE id = ?', id); });
  await expect(write(await claimed(id), id)).rejects.toThrow('the note went');
  expect([...held]).toEqual([]);
});

test('superseded: with its text it gets its vector, with its text gone it is deleted', async () => {
  const held = store('plain', () => {}), host = await claimed();
  kit.run("UPDATE oracle_documents SET superseded_by = 'newer', superseded_at = 5 WHERE id = 'd1'");
  expect(await host.indexing!.docText('d1')).toBe('words of d1');
  await write(host);
  expect([...held]).toEqual(['d1']);
  kit.run("DELETE FROM oracle_fts WHERE id = 'd1'");
  await expect(write(host)).rejects.toThrow('the note went');
});

test('with no claim: a note deleted and in a private space by the end of the write leaves no vector either', async () => {
  kit.note('d1', 'default'); kit.note('p1', 'birch');
  const held = store('plain', () => { softDelete('d1'); kit.run("UPDATE oracle_documents SET tenant_id = 'birch' WHERE id = 'd1'"); process.env.ORACLE_PRIVATE_SPACES = 'birch'; });
  await expect(write(newHost())).rejects.toThrow('in a private space');
  expect([...held]).toEqual([]);
});

test('no text index says nothing: a superseded note is not taken for deleted', () => {
  const db = new Database(':memory:');
  db.run("CREATE TABLE oracle_documents (id TEXT, superseded_by TEXT, superseded_at INTEGER); INSERT INTO oracle_documents VALUES ('s', 'newer', 5), ('d', NULL, 5)");
  expect(['s', 'd'].map((id) => noteDeleted(db, id))).toEqual([false, true]);
  db.close();
});
