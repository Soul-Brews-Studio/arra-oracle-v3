/** The notes of a space beside its own store (#3436): counts, and which ids are on one side only. */
import type { Database } from 'bun:sqlite';
import { privateStoreFor } from '@/vector/private-store.ts';
import { VectorStoreUnavailable } from '@/vector/store-unavailable.ts';
import type { Context } from './context.ts';

export interface State {
  notes: number;
  /** Notes with text: the ones that get a vector. */
  embeddable: string[];
  vectors: number;
  missing: string[];
  extra: string[];
  waiting: number;
  failed: number;
}

const hasTable = (sqlite: Database, name: string): boolean =>
  sqlite.query('SELECT 1 FROM sqlite_master WHERE type = \'table\' AND name = ?').get(name) !== null;

export async function storeIds({ space, within }: Pick<Context, 'space' | 'within'>): Promise<string[]> {
  try {
    return await within(async () => (await privateStoreFor(space)).ids());
  } catch (error) {
    // No folder or no table yet. Every other refusal stands: an unreadable store is not an empty one.
    if (error instanceof VectorStoreUnavailable && error.message === 'there is no vector store yet') return [];
    throw error;
  }
}

export function notesOf(sqlite: Database, space: string): { notes: number; embeddable: string[] } {
  const rows = sqlite.query(`SELECT d.id, EXISTS (SELECT 1 FROM oracle_fts_content f WHERE f.c0 = d.id) AS text
    FROM oracle_documents d WHERE lower(d.tenant_id) = ?`).all(space) as Array<{ id: string; text: number }>;
  return { notes: rows.length, embeddable: rows.filter((row) => row.text).map((row) => row.id) };
}

export function listed(sqlite: Database, space: string): { waiting: number; failed: number } {
  if (!hasTable(sqlite, 'private_vector_todo')) return { waiting: 0, failed: 0 };
  return sqlite.query('SELECT COUNT(*) AS waiting, COALESCE(SUM(tries > 0), 0) AS failed FROM private_vector_todo WHERE tenant_id = ?').get(space) as { waiting: number; failed: number };
}

export async function stateOf(context: Context): Promise<State> {
  const { sqlite, space } = context;
  const ids = await storeIds(context), { notes, embeddable } = notesOf(sqlite, space);
  const stored = new Set(ids), wanted = new Set(embeddable);
  return {
    notes, embeddable, vectors: ids.length,
    missing: embeddable.filter((id) => !stored.has(id)), extra: ids.filter((id) => !wanted.has(id)),
    ...listed(sqlite, space),
  };
}
