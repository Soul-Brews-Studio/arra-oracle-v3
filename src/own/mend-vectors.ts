/**
 * Does the store of the vectors hold what the list says? Its files may have been deleted, or a disk cut one of them. Then `arra` would say that it
 * searches by meaning, and find nothing that way. A note whose vector is not there is owed one again; a store that cannot be read is begun anew.
 */
import { sqlite } from '@/db/index.ts';
import { loadVectorConfig } from '@/vector/config.ts';
import { ensureVectorStoreConnected } from '@/vector/factory.ts';
import { quietly } from './app.ts';
import { keyOf, oweVectors } from './meaning.ts';

/** How many notes lost theirs. */
export async function mendVectors(): Promise<number> {
  const key = keyOf(loadVectorConfig());
  if (!key) return 0;
  const listed = sqlite.query(`SELECT chunk_id AS id, source_file AS note FROM vector_index_manifest
    WHERE model_key = ? AND content_hash LIKE 'sha256:%'`).all(key) as Array<{ id: string; note: string }>;
  if (!listed.length) return 0;
  const lost = await quietly(async () => {
    const store = await ensureVectorStoreConnected(key);
    try {
      const there = new Set(await store.listIdsByPrefix!(['']));
      return listed.filter(({ id }) => !there.has(id));
    } catch {
      await store.deleteCollection();
      return listed;
    }
  });
  if (!lost.length) return 0;
  const gone = JSON.stringify(lost.map(({ id }) => `${key}:${id}`));
  sqlite.query('DELETE FROM vector_index_manifest WHERE id IN (SELECT value FROM json_each(?))').run(gone);
  oweVectors();
  return new Set(lost.map(({ note }) => note)).size;
}
