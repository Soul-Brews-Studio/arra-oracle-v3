/**
 * Meaning search in a private space's own store (#3436), for the HTTP and the MCP search. The caller asks
 * privateVectorsOpen() first; without the token privateStoreFor refuses.
 *
 * The store names ids only. A hit counts when it is a live note of this space that passes the filters: a vector whose note
 * was removed by a run without the token is still in the store until the next job. Type, text and the rest come from the
 * database. Nothing here is kept between calls.
 */
import type { Database } from 'bun:sqlite';
import { sameSpace } from '@/middleware/space-id.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import type { SearchFilters } from '@/search/filters.ts';
import { allowedDocIds } from '@/search/filters-sql.ts';
import { FTS_BY_ID } from '@/search/fts-lookup.ts';
import { fetchPastFilters } from '@/search/vector-filter.ts';
import type { LanceHit } from './lance-store.ts';
import { privateStoreFor } from './private-store.ts';
import { cosineDistanceToSimilarity } from './scoring.ts';

export interface PrivateHit {
  id: string; type: string; content: string; source_file: string; concepts: string[]; project: string | null;
  source: 'vector'; score: number; distance: number; model: 'private';
}
type Row = { id: string; tenant_id: string; type: string; content: string; source_file: string; concepts: string | null; project: string | null };

export async function privateVectorHits(sqlite: Pick<Database, 'prepare'>, query: string, filters: SearchFilters, limit: number): Promise<PrivateHit[]> {
  const space = currentTenantId() ?? '';
  const store = await privateStoreFor(space);
  const live = new Map<string, Row>();
  let nearest: LanceHit[] = [];
  await fetchPastFilters(limit, async (k) => {
    nearest = await store.search(query, k);
    return { ids: nearest.map(({ id }) => id) };
  }, (ids) => {
    const allowed = allowedDocIds(sqlite as Database, ids, space, filters);
    for (const row of notesWithText(sqlite, [...allowed])) if (sameSpace(row.tenant_id, space)) live.set(row.id, row);
    return new Set(live.keys());
  }, true);
  return nearest.flatMap(({ id, distance }) => {
    const row = live.get(id);
    if (!row) return [];
    const { tenant_id: _space, ...note } = row;
    return [{ ...note, content: note.content.substring(0, 500), concepts: conceptsOf(note.concepts), source: 'vector' as const, score: cosineDistanceToSimilarity(distance), distance, model: 'private' as const }];
  }).slice(0, limit);
}

const notesWithText = (sqlite: Pick<Database, 'prepare'>, ids: string[]): Row[] => sqlite.prepare(`
  SELECT d.id, d.tenant_id, d.type, f.content, d.source_file, d.concepts, d.project
  FROM oracle_documents d JOIN ${FTS_BY_ID} f ON f.id = d.id WHERE d.id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(ids)) as Row[];

function conceptsOf(raw: string | null): string[] {
  try { const list = JSON.parse(raw || '[]'); return Array.isArray(list) ? list.map(String) : []; } catch { return []; }
}
