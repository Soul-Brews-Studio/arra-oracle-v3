/**
 * Does the store of the vectors hold what the list says? Its files may have been deleted, or a disk cut one of them. Then `arra` would say that it
 * searches by meaning, and find nothing that way. A note whose vector is not there is owed one again; a store that cannot be read is begun anew.
 * And the other way round: a vector that no line names and no note has was written just before a program was stopped, and goes.
 */
import { sqlite } from '@/db/index.ts';
import { loadVectorConfig } from '@/vector/config.ts';
import { ensureVectorStoreConnected } from '@/vector/factory.ts';
import { quietly } from './app.ts';
import { keyOf, oweVectors } from './meaning.ts';

/** The vector of a name in a note belongs to the note. */
const NOTE = "CASE instr(value, ':entity:') WHEN 0 THEN value ELSE substr(value, 1, instr(value, ':entity:') - 1) END";
const withoutNote = (ids: string[]) => (ids.length ? sqlite.query(`SELECT value AS id FROM json_each(?)
  WHERE NOT EXISTS (SELECT 1 FROM oracle_documents d WHERE d.id = ${NOTE})`).all(JSON.stringify(ids)) as Array<{ id: string }> : []).map(({ id }) => id);

/** How many notes lost theirs. */
export async function mendVectors(): Promise<number> {
  const key = keyOf(loadVectorConfig());
  if (!key) return 0;
  const listed = sqlite.query(`SELECT chunk_id AS id, source_file AS note FROM vector_index_manifest
    WHERE model_key = ? AND content_hash LIKE 'sha256:%'`).all(key) as Array<{ id: string; note: string }>;
  if (!listed.length) return 0;
  const lost = await quietly(async () => {
    const store = await ensureVectorStoreConnected(key);
    let there: Set<string>;
    try { there = new Set(await store.listIdsByPrefix!([''])); } catch { // only a store that cannot be read is begun anew
      await store.deleteCollection();
      return listed;
    }
    const known = new Set(listed.map(({ id }) => id));
    try {
      const nobodys = withoutNote([...there].filter((id) => !known.has(id)));
      for (let i = 0; i < nobodys.length; i += 500) await store.deleteDocuments?.(nobodys.slice(i, i + 500));
    } catch (error) { console.warn('[own arra] vectors without a note stay until the next look:', error instanceof Error ? error.message : error); }
    return listed.filter(({ id }) => !there.has(id));
  });
  if (!lost.length) return 0;
  const gone = JSON.stringify(lost.map(({ id }) => `${key}:${id}`));
  sqlite.query('DELETE FROM vector_index_manifest WHERE id IN (SELECT value FROM json_each(?))').run(gone);
  oweVectors();
  return new Set(lost.map(({ note }) => note)).size;
}
