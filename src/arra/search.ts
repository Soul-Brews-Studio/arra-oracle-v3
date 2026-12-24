/**
 * Grouped search: results come back per SOURCE — `self`, then one group per `hub:<name>` —
 * each ranked on its own. Scores are comparable only inside a group (a hub's rows may come from
 * another embedder, or FTS only), so nothing is merged or re-ranked across groups.
 *
 *   "q"          every source        "self:q"   only this arra's own memory
 *   "shared:q"   only hub:<name> rows (what sync brought in)
 *
 * Purely local: hub rows are the synced cache, so a hub that is down never breaks search.
 * Each joined hub gets a note (last sync, expired) instead.
 */

import type { Database } from 'bun:sqlite';
import { handleSearch } from '../server/handlers.ts';
import { buildFtsQuery } from '../server/handlers.ts';
import { isExpired, readHubs } from './state.ts';
import { embedderInfo, SELF, sourceOf } from './status.ts';
import { FTS_CONTENT_BY_ID, FTS_MATCH_CONTENT } from '../search/fts-lookup.ts';
import { currentTenantId, tenantSql } from '../middleware/tenant.ts';
import { handleTenantHybridSearch } from '../routes/search/tenant-hybrid.ts';
import { getSetting } from '../db/index.ts';
import { commonTerms } from '../search/common-terms.ts';
import { NO_FILTERS } from '../search/filters.ts';
import { buildTenantFtsQuery } from '../search/query.ts';
import { thaiWordHits, thaiWordsMatch, wordsAfter, type WordHit } from '../search/thai-words.ts';
import { planTierSearch } from '../tiers/search.ts';
import { loadTiers } from '../tiers/store.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export type Scope = 'all' | 'self' | 'shared';
export interface Hit { n: number; id: string; title: string; score: number; snippet: string; source_file: string }
export interface Group { source: string; ranking: string; results: Hit[] }

export function parseScope(raw: string): { scope: Scope; query: string } {
  const m = raw.trim().match(/^(self|shared):\s*(.*)$/i);
  return m ? { scope: m[1].toLowerCase() as Scope, query: m[2].trim() } : { scope: 'all', query: raw.trim() };
}

const titleOf = (content: string, file: string) =>
  (content.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').trim() || file).slice(0, 90);
const snippetOf = (content: string) => content.replace(/\s+/g, ' ').trim().slice(0, 160);

/** A space other than the default one: its list may show several notes of one file. */
const inNamedSpace = () => { const id = currentTenantId(); return !!id && id !== 'default'; };

async function selfGroup(sqlite: Database, query: string, limit: number): Promise<Group> {
  // A named space reads its own notes (keyword only when it is private, tenant-hybrid.ts); handleSearch reads the default space.
  const named = inNamedSpace() ? await handleTenantHybridSearch(query, 'all', limit * 3, 0, 'hybrid') : null;
  const res = named ?? await handleSearch(query, 'all', limit * 3, 0, 'hybrid');
  const ids = res.results.map((r) => r.id);
  const origins = new Map<string, string | null>();
  if (ids.length) {
    const rows = sqlite.query(`SELECT id, origin FROM oracle_documents WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as Array<{ id: string; origin: string | null }>;
    for (const row of rows) origins.set(row.id, row.origin);
  }
  const mine = res.results.filter((r) => sourceOf(origins.get(r.id)) === SELF).slice(0, limit);
  return {
    source: SELF,
    ranking: res.vectorAvailable ? `hybrid (${embedderInfo().model})` : 'fts',
    results: mine.map((r, i) => ({ n: i + 1, id: r.id, title: titleOf(r.content, r.source_file), score: Number((r.score ?? 0).toFixed(4)), snippet: snippetOf(r.content), source_file: r.source_file })),
  };
}

function hubGroups(sqlite: Database, query: string, limit: number): Group[] {
  const fts = buildFtsQuery(query);
  if (!fts) return [];
  const tenant = tenantSql('d'), open = openRows(sqlite); // the request's tenant, else default (#3313): hub rows of other tenants stay out
  const rows = sqlite.query(`
    SELECT d.id, d.origin, d.source_file, ${FTS_MATCH_CONTENT} AS content, bm25(oracle_fts) AS rank
      FROM oracle_fts f JOIN oracle_documents d ON d.id = f.id
     WHERE oracle_fts MATCH ? AND d.origin LIKE 'hub:%' AND d.superseded_by IS NULL ${tenant.clause}${open}
     ORDER BY rank LIMIT ?`).all(fts, ...tenant.params, limit * 20) as Array<{ id: string; origin: string; source_file: string; content: string; rank: number }>;
  const groups = new Map<string, Hit[]>();
  for (const row of rows) {
    const hits = groups.get(row.origin) ?? [];
    if (hits.length >= limit) continue;
    hits.push({ n: hits.length + 1, id: row.id, title: titleOf(row.content, row.source_file), score: Number((-row.rank).toFixed(4)), snippet: snippetOf(row.content), source_file: row.source_file });
    groups.set(row.origin, hits);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([source, results]) => ({ source, ranking: 'fts (bm25)', results }));
}

/** The notes that only the words of the question's Thai runs find, after each source's own hits, as far as `limit` leaves room (#3436). */
function addThaiWords(sqlite: Database, groups: Group[], query: string, scope: Scope, limit: number): void {
  const isCommon = commonTerms(sqlite);
  const named = inNamedSpace();
  const own = thaiWordsMatch(query, isCommon, named ? buildTenantFtsQuery(query) : buildFtsQuery(query, isCommon)); // what selfGroup searched
  const theirs = thaiWordsMatch(query, isCommon, buildFtsQuery(query)); // what hubGroups searched
  if (!own && !theirs) return;
  const plan = planTierSearch(loadTiers(getSetting));
  const add = (source: string, ranking: string, hits: WordHit[], onePerFile = false) => {
    const group = groups.find((g) => g.source === source) ?? { source, ranking, results: [] };
    const words = hits.map((h): Hit => ({ n: 0, id: h.id, title: titleOf(h.content, h.source_file), score: h.score, snippet: snippetOf(h.content), source_file: h.source_file }));
    const page = [...group.results, ...wordsAfter(group.results, words, onePerFile)].slice(0, limit);
    group.results = page.map((hit, i) => ({ ...hit, n: i + 1, score: Number(hit.score.toFixed(4)) }));
    if (page.length && !groups.includes(group)) groups.push(group);
  };
  if (scope !== 'shared') add(SELF, 'fts', thaiWordHits(sqlite, own, { filters: NO_FILTERS, plan, only: { sql: "d.origin IS NULL OR d.origin NOT LIKE 'hub:%'", params: [] }, onePerFile: !named }), !named);
  if (scope === 'self') return;
  const shared = thaiWordHits(sqlite, theirs, { filters: NO_FILTERS, plan, only: { sql: "d.origin LIKE 'hub:%' AND d.superseded_by IS NULL", params: [] } });
  for (const source of new Set(shared.map((hit) => hit.origin!))) add(source, 'fts (bm25)', shared.filter((hit) => hit.origin === source));
  groups.sort((a, b) => Number(b.source === SELF) - Number(a.source === SELF) || a.source.localeCompare(b.source));
}

export async function groupedSearch(sqlite: Database, raw: string, limit = 10) {
  const { scope, query } = parseScope(raw);
  if (!query) throw new Error('empty query');
  const groups: Group[] = [];
  if (scope !== 'shared') groups.push(await selfGroup(sqlite, query, limit));
  if (scope !== 'self') groups.push(...hubGroups(sqlite, query, limit));
  const notes = scope === 'self' ? [] : readHubs().map((h) =>
    isExpired(h.expiresAt) ? `hub:${h.name} expired ${h.expiresAt}: rows shown are the last sync (${h.lastSyncAt ?? 'never'})`
      : `hub:${h.name} last sync ${h.lastSyncAt ?? 'never'}`);
  addThaiWords(sqlite, groups, query, scope, limit);
  return {
    query, scope,
    total: groups.reduce((n, g) => n + g.results.length, 0),
    groups,
    notes: [...notes, 'scores compare only within a group'],
  };
}

/** One document by id in the request's tenant: this arra's own copy (self or synced hub row). */
export function readLocal(sqlite: Database, id: string) {
  const tenant = tenantSql('d'); // no header reads the default tenant's note only (#3313)
  const doc = sqlite.query(`SELECT id, type, source_file, origin, created_by, concepts, superseded_by FROM oracle_documents d WHERE id = ? ${tenant.clause}${openRows(sqlite)}`).get(id, ...tenant.params) as
    { id: string; type: string; source_file: string; origin: string | null; created_by: string | null; concepts: string; superseded_by: string | null } | null;
  if (!doc) return null;
  const fts = sqlite.query(FTS_CONTENT_BY_ID).get(id) as { content: string } | null;
  const content = fts?.content ?? '';
  return { id: doc.id, source: sourceOf(doc.origin), type: doc.type, title: titleOf(content, doc.source_file), source_file: doc.source_file,
    created_by: doc.created_by, superseded_by: doc.superseded_by, content };
}
