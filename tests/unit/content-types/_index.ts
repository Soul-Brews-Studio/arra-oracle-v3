import { parseLearningFile } from '@/indexer/parser.ts';
import { storeDocuments } from '@/indexer/storage.ts';

/** Parse a note the way the indexer does and store it, into the harness database. */
export async function indexNote(h: { dbMod: { db: any; sqlite: any } }, filename: string, content: string): Promise<string[]> {
  const docs = parseLearningFile(filename, content);
  await storeDocuments(h.dbMod.sqlite, h.dbMod.db, null, null, docs);
  return docs.map((d) => d.id);
}

export const rowOf = (h: { sqlite: any }, id: string) => h.sqlite.prepare('SELECT * FROM oracle_documents WHERE id = ?').get(id) as Record<string, any>;
export const fieldsOf = (h: { sqlite: any }, id: string) => h.sqlite.prepare('SELECT field, delta, value_text, value_num FROM node_field WHERE node_id = ? ORDER BY field, delta').all(id) as Array<Record<string, any>>;
