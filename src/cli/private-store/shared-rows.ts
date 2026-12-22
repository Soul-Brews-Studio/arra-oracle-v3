/** Which rows of a shared collection belong to a space, and everything a row holds (#3436): id, text, metadata, vector. */
import type { Database } from 'bun:sqlite';
import { baseDocId } from '@/indexer/private-docs.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import type { VectorStoreAdapter } from '@/vector/adapter.ts';
import { Refused } from './context.ts';
import { strictCount } from './shared.ts';

export interface RowData { id: string; document: string; metadata: Record<string, string | number>; vector: number[] }

/** The space of each note id that has a note row. */
export function spacesOfNotes(sqlite: Database, ids: string[]): Map<string, string> {
  const rows = sqlite.query('SELECT id, lower(tenant_id) AS space FROM oracle_documents WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids)) as Array<{ id: string; space: string }>;
  return new Map(rows.map((row) => [row.id, row.space]));
}

/** The space a row's own metadata names; '' when it has no stamp, or an empty one. */
export function stampOf(metadata: unknown): string {
  const meta = metadata as Record<string, unknown> | null;
  const tag = meta?.tenant_id ?? meta?.tenantId ?? meta?.tenant;
  return typeof tag === 'string' && tag.trim() ? canonicalSpaceId(tag) : '';
}

export interface Owned {
  total: number;
  ids: string[];
  /** Rows with no note and no stamp: nothing says whose they are. */
  unsure: number;
  /** Rows stamped with this space whose note is in another one: they are not moved. */
  crossed: number;
}

/** The note row says whose a row is; where the note is gone, the row's own metadata does. */
export async function idsOfSpace(store: VectorStoreAdapter, sqlite: Database, space: string, maxRows: number): Promise<Owned> {
  const total = await strictCount(store);
  if (total === 0) return { total, ids: [], unsure: 0, crossed: 0 };
  if (total > maxRows) throw new Refused(`a shared collection holds ${total} rows, more than --max-rows ${maxRows}`);
  if (!store.getAllMetadata) throw new Refused('a shared store cannot list its rows');
  const all = await store.getAllMetadata(total + 1);
  if (all.ids.length < total) throw new Refused('a shared store did not list all of its rows');
  const notes = spacesOfNotes(sqlite, all.ids.map(baseDocId));
  const ids: string[] = [];
  let unsure = 0, crossed = 0;
  all.ids.forEach((id, i) => {
    const note = notes.get(baseDocId(id)), stamp = stampOf(all.metadatas[i]);
    if ((note ?? stamp) === space) ids.push(id);
    if (note === undefined && stamp === '') unsure++;
    if (note !== undefined && note !== space && stamp === space) crossed++;
  });
  return { total, ids, unsure, crossed };
}

/** Everything of these rows; a row that cannot be read whole refuses the lot. */
export async function readRows(store: VectorStoreAdapter, ids: string[]): Promise<RowData[]> {
  if (ids.length === 0) return [];
  if (!store.getAllEmbeddings) throw new Refused('a shared store cannot give its vectors back');
  const total = await strictCount(store), wanted = new Set(ids);
  const all = await store.getAllEmbeddings(total + 1);
  const rows: RowData[] = [];
  for (let i = 0; i < all.ids.length; i++) {
    const id = all.ids[i]!;
    if (!wanted.has(id)) continue;
    const vector = Array.from(all.embeddings[i] ?? []);
    const metadata = all.metadatas[i] as RowData['metadata'] | null;
    const document = all.documents?.[i] ?? await textOf(store, id, vector, total);
    if (typeof document !== 'string' || !metadata || vector.length === 0 || !vector.every(Number.isFinite)) throw new Refused('a row of the shared store cannot be read whole');
    rows.push({ id, document, metadata, vector });
  }
  if (rows.length !== wanted.size) throw new Refused('a row of the shared store cannot be read whole');
  return rows;
}

/** For a store whose listing leaves the text out: the row is among the nearest to its own vector. */
async function textOf(store: VectorStoreAdapter, id: string, vector: number[], total: number): Promise<string | undefined> {
  if (!store.queryByVector) throw new Refused('a shared store cannot give the text of its rows back');
  for (let k = 8; ; k *= 8) {
    const near = await store.queryByVector(vector, Math.min(k, total));
    const at = near.ids.indexOf(id);
    if (at >= 0) return near.documents[at];
    if (k >= total) return undefined;
  }
}
