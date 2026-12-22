/**
 * Meaning search in a private space's own store (#3436), for the HTTP and the MCP search. The caller asks
 * privateVectorsOpen() first; without the token privateStoreFor refuses.
 *
 * The store names ids only. A hit counts when it is a live note of this space that passes the filters: a vector whose note
 * was removed by a run without the token is still in the store until the next job. Type, text and the rest come from the
 * database.
 *
 * One question is embedded once: the store is asked for the most a search can want, and inside one search's shareNearest
 * both its reads are cut from that answer (src/search/nearest.ts). Nothing lives longer than that search, and every read
 * goes through privateStoreFor, which asks for the token mark, before it sees a shared answer.
 */
import type { Database } from 'bun:sqlite';
import { currentTenantId } from '@/middleware/tenant.ts';
import type { SearchFilters } from '@/search/filters.ts';
import { allowedDocIds } from '@/search/filters-sql.ts';
import { FTS_BY_ID } from '@/search/fts-lookup.ts';
import { nearest as askOnce } from '@/search/nearest.ts';
import { fetchPastFilters, MAX_FILTERED_FETCH } from '@/search/vector-filter.ts';
import type { LanceHit } from './lance-store.ts';
import { privateStoreFor } from './private-store.ts';
import { cosineDistanceToSimilarity } from './scoring.ts';

export interface PrivateHit {
  id: string; type: string; content: string; source_file: string; concepts: string[]; project: string | null;
  source: 'vector'; score: number; distance: number; model: 'private';
}
/** Per space, what tells one store from another in a search's own shared reads. It holds nothing. */
const stores = new Map<string, object>();
const sharedAs = (space: string): object => stores.get(space) ?? stores.set(space, {}).get(space)!;
type Row = { id: string; type: string; content: string; source_file: string; concepts: string | null; project: string | null };

export async function privateVectorHits(sqlite: Pick<Database, 'prepare'>, query: string, filters: SearchFilters, limit: number): Promise<PrivateHit[]> {
  const space = currentTenantId() ?? '';
  const store = await privateStoreFor(space);
  const live = new Map<string, Row>();
  let nearest: LanceHit[] = [];
  let found: Promise<{ ids: string[]; metadatas: LanceHit[] }> | undefined;
  const all = () => found ??= askOnce(sharedAs(space), query, MAX_FILTERED_FETCH, 1, async (k) => {
    const hits = await store.search(query, k);
    return { ids: hits.map(({ id }) => id), metadatas: hits };
  });
  await fetchPastFilters(limit, async (k) => {
    nearest = (await all()).metadatas.slice(0, k);
    return { ids: nearest.map(({ id }) => id) };
  }, (ids) => {
    const own = allowedDocIds(sqlite as Database, ids, space, filters); // in this space, and past the filters
    for (const row of notesWithText(sqlite, [...own])) live.set(row.id, row);
    return new Set(live.keys());
  }, true);
  return nearest.flatMap(({ id, distance }) => {
    const row = live.get(id);
    if (!row) return [];
    return [{ ...row, content: row.content.substring(0, 500), concepts: conceptsOf(row.concepts), source: 'vector' as const, score: cosineDistanceToSimilarity(distance), distance, model: 'private' as const }];
  }).slice(0, limit);
}

const notesWithText = (sqlite: Pick<Database, 'prepare'>, ids: string[]): Row[] => sqlite.prepare(`
  SELECT d.id, d.type, f.content, d.source_file, d.concepts, d.project
  FROM oracle_documents d JOIN ${FTS_BY_ID} f ON f.id = d.id WHERE d.id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(ids)) as Row[];

function conceptsOf(raw: string | null): string[] {
  try { const list = JSON.parse(raw || '[]'); return Array.isArray(list) ? list.map(String) : []; } catch { return []; }
}
