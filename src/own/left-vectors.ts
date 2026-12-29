/**
 * A note goes in two steps, first its rows, then its vectors, and a program can be stopped between them. The list of vectors (vector_index_manifest) still
 * has its lines then, and a line without a note says which vector has to go. All of them are looked through when `arra` is typed; that takes too long for
 * every question, so a removal sets a mark, and the next question does it only when the mark is still there.
 */
import { db, getSetting, setSetting, sqlite } from '@/db/index.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { loadVectorConfig } from '@/vector/config.ts';
import { dropVectors, keyOf } from './meaning.ts';

const HALFWAY = 'own_vectors_left';
/** The mark of an earlier removal, that was stopped: it stays until `removeLeft`. */
let earlier = false;
/** The first step. */
export function removeRows(ids: string[]): void {
  if (!ids.length) return;
  earlier = !!getSetting(HALFWAY);
  setSetting(HALFWAY, 'yes');
  removeDocuments({ sqlite, db }, ids);
}
/** The second one. */
export async function removeVectors(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await dropVectors(ids);
  if (!earlier) setSetting(HALFWAY, '');
}

/** What a stopped removal left. `all`: whether there is a mark or not. */
export async function removeLeft(all: boolean): Promise<void> {
  if (!all && !getSetting(HALFWAY)) return;
  const key = keyOf(loadVectorConfig());
  if (!key) return;
  const left = sqlite.query(`SELECT m.chunk_id AS id FROM vector_index_manifest m
    WHERE m.model_key = ? AND NOT EXISTS (SELECT 1 FROM oracle_documents d WHERE d.id = m.chunk_id)`).all(key) as Array<{ id: string }>;
  try { await dropVectors(left.map(({ id }) => id)); } catch (error) {
    if (all) throw error;
    return; // a question is answered all the same, and the mark stays
  }
  if (getSetting(HALFWAY)) setSetting(HALFWAY, '');
}
