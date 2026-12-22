/**
 * Which rows of the shared store belong to a private space (#3436, #3458) and are never copied: the stored stamp says so, or
 * the note the id stands for lies in one (an older version embedded private notes without a stamp).
 */
import { Database } from 'bun:sqlite';
import { baseDocId } from '@/indexer/private-docs.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { stampOf } from '@/plugins/sdk/vector-stored.ts';

export type LeftOut = 'private' | 'unreadable';
export interface PrivateRule { leftOut(id: string, metadata: string): LeftOut | undefined }

const baseId = (id: string) => baseDocId(id).replace(/__chunk_\d+$/, '');
const parsed = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };

/** `spaces` empty: the caller has said that no space is private. The database is opened read-only. */
export function privateRule(dbFile: string, spaces: string[]): PrivateRule {
  if (spaces.length === 0) return { leftOut: () => undefined };
  const wanted = new Set(spaces.map((space) => canonicalSpaceId(space)));
  const db = new Database(dbFile, { readonly: true });
  const spaceOf = new Map<string, string>();
  try {
    db.run('PRAGMA busy_timeout = 10000');
    for (const row of db.query('SELECT id, tenant_id AS space FROM oracle_documents').iterate() as Iterable<{ id: string; space: string | null }>) {
      spaceOf.set(row.id, canonicalSpaceId(row.space ?? 'default'));
    }
  } finally { db.close(); }
  return {
    leftOut(id, metadata) {
      const value = parsed(metadata);
      const source = (value as { source_doc_id?: unknown } | null)?.source_doc_id;
      const notes = [id, baseId(id), ...(typeof source === 'string' ? [source] : [])];
      const stamp = stampOf(value);
      if (typeof stamp === 'object' && wanted.has(canonicalSpaceId(stamp.space))) return 'private';
      if (notes.some((note) => wanted.has(spaceOf.get(note) ?? ''))) return 'private';
      return stamp === 'unknown' && !notes.some((note) => spaceOf.has(note)) ? 'unreadable' : undefined;
    },
  };
}
