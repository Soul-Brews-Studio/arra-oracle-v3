// The claim is asked once more where the vector is written: the note can go, move or be made private while the store embeds or waits (#3436).
import { afterEach, expect, test } from 'bun:test';
import { removeNoteRows } from '@/indexer/remove-documents.ts';
import type { StoredGuard } from '@/vector/adapter.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { realStore, unitEmbedder } from '../vector-write/_real-store.ts';
import { newHost, useNotes } from './_kit.ts';

const kit = useNotes();
const embed = unitEmbedder.embed;
afterEach(() => { unitEmbedder.embed = embed; });

const meanwhile: Array<[string, () => void, string]> = [
  ['the note is deleted', () => kit.env.dbMod.sqlite.transaction(() => { removeNoteRows(kit.env.dbMod.sqlite, ['c1']); kit.run("DELETE FROM oracle_documents WHERE id = 'c1'"); })(), 'the note went'],
  ['the note moves', () => kit.run("UPDATE oracle_documents SET tenant_id = 'maple' WHERE id = 'c1'"), 'not in the space it was in'],
  ['its space becomes private', () => { process.env.ORACLE_PRIVATE_SPACES = 'cedar'; }, 'in a private space'],
  ['another worker takes the job over', () => kit.run('UPDATE indexing_jobs SET claimed_at = claimed_at + 1'), 'the claim on the note ended'],
];
async function claimed() {
  kit.note('m1', 'maple'); kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  const host = newHost();
  await host.indexing!.claim('m');
  return host;
}
const write = async (host: ReturnType<typeof newHost>, id: string) => (await host.vector!.connect('m')).addDocuments([{ id, document: 'words', metadata: {} }]);

for (const kind of ['guarded', 'plain'] as const) {
  test.each(meanwhile)(`a ${kind} store: %s after the first check: nothing is written`, async (_what, change, message) => {
    const host = await claimed(), written: string[] = [];
    const none = { ids: [], metadatas: [] };
    const store = {
      query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }),
      getMetadataByIds: async () => { if (kind === 'plain') change(); return none; }, // read inside the lock, before the write
      addDocuments: async (docs: Array<{ id: string }>) => { written.push(...docs.map((d) => d.id)); },
      ...(kind === 'guarded' ? { addDocumentsGuarded: async (docs: Array<{ id: string }>, guard: StoredGuard) => { change(); guard(() => none); written.push(...docs.map((d) => d.id)); } } : {}),
    };
    setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => store as never, embedder: () => unitEmbedder });
    await expect(write(host, 'c1')).rejects.toThrow(message);
    expect(written).toEqual([]);
  });
}

test.each(['sqlite-vec', 'lancedb'] as const)('the real %s: a note deleted while its text is embedded leaves no vector; one that stays gets its own', async (kind) => {
  const store = await realStore(kind);
  await store.connect(); await store.ensureCollection();
  const host = await claimed();
  await write(host, 'c1__chunk_0');
  expect((await store.getMetadataByIds!(['c1__chunk_0'])).metadatas.map((m) => m.tenant_id)).toEqual(['cedar']);
  unitEmbedder.embed = async (texts) => { meanwhile[0][1](); return embed(texts); };
  await expect(write(host, 'c1')).rejects.toThrow('the note went');
  expect((await store.getMetadataByIds!(['c1'])).ids).toEqual([]);
  await store.close();
});
