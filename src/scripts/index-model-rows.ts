/**
 * Rows `index-model` embeds, and the private-space guards around them (#3383). A private space (ORACLE_PRIVATE_SPACES) is
 * keyword-only: its documents never enter the shared vector store, and a rebuild must not silently erase vectors that
 * an earlier version already wrote there without telling the operator first.
 */
import type { Database } from 'bun:sqlite';
import { FTS_BY_ID } from '../search/fts-lookup.ts';
import { notPrivateSql } from '../middleware/private-spaces.ts';
import { privateDocIds } from '../indexer/private-docs.ts';
import { openRows } from '@/indexer/closed-notes.ts';
import type { VectorDocument } from '@/vector/types.ts';

export interface DbVectorRow {
  id: string;
  tenant_id: string;
  type: string;
  content: string;
  source_file: string;
  concepts: string;
  project: string | null;
  created_at: number;
}

/** Every document that may be embedded: all spaces except the private ones. `id`: only this one, if it may. */
export function selectVectorRows(sqlite: Pick<Database, 'prepare'>, id?: string): DbVectorRow[] {
  const hide = notPrivateSql('d');
  return sqlite.prepare(`
    SELECT d.id, d.tenant_id, d.type, GROUP_CONCAT(f.content, '\n') as content,
      d.source_file, d.concepts, d.project, d.created_at
    FROM oracle_documents d
    JOIN ${FTS_BY_ID} f ON d.id = f.id
    WHERE ${id === undefined ? '1 = 1' : 'd.id = ?'} ${hide.clause}${openRows(sqlite as Database)}
    GROUP BY d.id
    ORDER BY d.created_at DESC
  `).all(...(id === undefined ? [] : [id]), ...hide.params) as DbVectorRow[];
}

/** What is embedded of a row, and what lies beside its vector. */
export function vectorDoc(row: DbVectorRow): VectorDocument {
  return {
    id: row.id,
    document: row.content,
    metadata: {
      type: row.type,
      source_file: row.source_file,
      concepts: row.concepts,
      tenant_id: row.tenant_id,
      ...(row.project && { project: row.project }),
    },
  };
}

/** The private ids the previous manifest already holds: kept out of stale pruning, so an incremental run leaves them alone. */
export function manifestPrivateIds(sqlite: Pick<Database, 'prepare'>, previous: Map<string, unknown>): Set<string> {
  return privateDocIds(sqlite, [...previous.keys()]);
}

/**
 * A rebuild replaces the whole collection (--force, or a store that cannot delete single ids). With private ids still in
 * the manifest that would erase them without a word, so refuse unless --drop-private says it is wanted. Returns the message.
 */
export function replaceRefusal(opts: { force: boolean; canDelete: boolean; privateCount: number; dropPrivate: boolean }): string | null {
  if (opts.privateCount === 0 || opts.dropPrivate) return null;
  if (!opts.force && opts.canDelete) return null;
  const why = opts.force ? '--force replaces the whole collection' : 'this store cannot delete single ids, so every change replaces the whole collection';
  return `Refusing: ${opts.privateCount} private-space vector(s) are present and ${why}. Pass --drop-private to drop them as well, or run "vectors purge-private" first.`;
}
