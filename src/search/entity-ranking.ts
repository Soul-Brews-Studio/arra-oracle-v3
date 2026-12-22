import { and, eq, inArray } from 'drizzle-orm';
import type { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import * as schema from '../db/schema.ts';
import { extractEntities } from '../vector/entities.ts';
import { expansionPhrasesForText } from './acronyms.ts';
import { entityKey } from './entity-key.ts';
import { isBelow } from './thai-word-hits.ts';
import { noteEntityBoostOutcome } from './signal-health.ts';
import { extraDocumentEntities, extraQueryKeys } from '../extensions/index.ts';
import { span } from '../telemetry/otel.ts';

const ENTITY_BOOST_PER_MATCH = 0.08;
const ENTITY_BOOST_CAP = 0.24;
const MAX_ENTITY_QUERY_KEYS = 16;
const MAX_RANKING_CANDIDATES = 100;
const QUERY_STOPWORDS = new Set(['a', 'an', 'and', 'are', 'but', 'for', 'from', 'how', 'the', 'this', 'that', 'what', 'when', 'where', 'with', 'why']);

type OracleDb = BunSQLiteDatabase<typeof schema>;
type OracleDbInput = OracleDb | Database;
export type EntityLinkRecord = {
  id: string;
  tenantId: string;
  documentId: string;
  entity: string;
  entityKey: string;
  weight: number;
  createdAt: number;
  updatedAt: number;
};
type EntityRankFields = { entity_score?: number; entity_matches?: string[] };
type Rankable = { id: string; score?: number };
type LinkRow = { documentId: string; entity: string; entityKey: string; weight: number };
export type EntitySignal = { score: number; matches: string[] };

export { entityKey };

export function entityLinksForDocument(input: {
  documentId: string;
  tenantId?: string;
  content: string;
  concepts?: unknown;
  now?: number;
  /** More entities for this document: the Thai NER cache (replaceEntityLinks reads it when this is absent). */
  extraEntities?: string[];
}): EntityLinkRecord[] {
  const tenantId = input.tenantId?.trim() || 'default';
  const now = input.now ?? Date.now();
  const links = new Map<string, { entity: string; weight: number }>();
  for (const entity of [...extractEntities(input.content, input.concepts), ...(input.extraEntities ?? [])]) {
    const key = entityKey(entity);
    if (!key) continue;
    const existing = links.get(key);
    links.set(key, { entity: existing?.entity ?? entity, weight: (existing?.weight ?? 0) + 1 });
  }
  return [...links.entries()].map(([key, link]) => ({
    id: `${tenantId}:${input.documentId}:${key}`,
    tenantId,
    documentId: input.documentId,
    entity: link.entity,
    entityKey: key,
    weight: link.weight,
    createdAt: now,
    updatedAt: now,
  }));
}

function toDb(input: OracleDbInput): OracleDb {
  return 'prepare' in input ? drizzle(input, { schema }) : input;
}

function replaceEntityLinksUntraced(dbInput: OracleDbInput, input: Parameters<typeof entityLinksForDocument>[0]): void {
  const db = toDb(dbInput);
  const raw = ('prepare' in dbInput ? dbInput : (dbInput as unknown as { $client?: Database }).$client);
  const extraEntities = input.extraEntities ?? (raw ? extraDocumentEntities(raw, input.documentId, input.content) : []);
  const links = entityLinksForDocument({ ...input, extraEntities });
  const tenantId = input.tenantId?.trim() || 'default';
  try {
    db.delete(schema.oracleEntityLinks)
      .where(and(
        eq(schema.oracleEntityLinks.tenantId, tenantId),
        eq(schema.oracleEntityLinks.documentId, input.documentId),
      ))
      .run();
    if (links.length > 0) db.insert(schema.oracleEntityLinks).values(links).run();
  } catch (error) {
    if (!isMissingEntityTable(error)) throw error;
  }
}

export function rerankByEntityLinks<T extends Rankable>(
  dbInput: OracleDbInput,
  results: T[],
  query: string,
  tenantId?: string,
): Array<T & EntityRankFields> {
  const ids = results.map((result) => result.id).filter(Boolean).slice(0, MAX_RANKING_CANDIDATES);
  const signals = entitySignalsForCandidates(dbInput, ids, query, tenantId);
  // Recorded either way: a boost that never applies is otherwise indistinguishable from one
  // that applies and changes nothing (#2876, #2878).
  noteEntityBoostOutcome(signals.size > 0);
  if (signals.size === 0) return results;

  return results.map((result, index) => {
    const signal = isBelow(result) ? undefined : signals.get(result.id); // a words-only Thai hit stays below
    const matches = signal?.matches ?? [];
    const boost = Math.min(ENTITY_BOOST_CAP, matches.length * ENTITY_BOOST_PER_MATCH);
    return {
      ...result,
      score: boost ? Number(((result.score ?? 0) + boost).toFixed(6)) : result.score,
      ...(boost ? { entity_score: Number(boost.toFixed(3)), entity_matches: matches } : {}),
      __entityIndex: index,
    };
  }).sort((a, b) => ((b.score ?? 0) - (a.score ?? 0)) || a.__entityIndex - b.__entityIndex)
    .map(({ __entityIndex, ...result }) => result as T & EntityRankFields);
}

function entitySignalsForCandidatesUntraced(
  dbInput: OracleDbInput,
  candidateIds: string[],
  query: string,
  tenantId?: string,
): Map<string, EntitySignal> {
  const db = toDb(dbInput);
  const ids = [...new Set(candidateIds.filter(Boolean))].slice(0, MAX_RANKING_CANDIDATES);
  const keys = entityKeysForQuery(query);
  if (ids.length === 0 || keys.length === 0) return new Map();
  const linkMap = new Map<string, Map<string, LinkRow>>();
  const owners = tenantId ? undefined : candidateTenants(db, ids);
  try {
    const rows = db.select({
      tenantId: schema.oracleEntityLinks.tenantId,
      documentId: schema.oracleEntityLinks.documentId,
      entity: schema.oracleEntityLinks.entity,
      entityKey: schema.oracleEntityLinks.entityKey,
      weight: schema.oracleEntityLinks.weight,
    }).from(schema.oracleEntityLinks)
      .where(tenantId
        ? and(
          inArray(schema.oracleEntityLinks.entityKey, keys),
          inArray(schema.oracleEntityLinks.documentId, ids),
          eq(schema.oracleEntityLinks.tenantId, tenantId),
        )
        : and( // no tenant: the candidates' own tenants, so idx_entity_links_tenant_doc applies (else a 3.9M-row scan, 2.2 s)
          inArray(schema.oracleEntityLinks.tenantId, owners!.size ? [...new Set(owners!.values())] : ['']),
          inArray(schema.oracleEntityLinks.entityKey, keys),
          inArray(schema.oracleEntityLinks.documentId, ids),
        ))
      .all();
    for (const row of rows) {
      if (owners && owners.get(row.documentId) !== row.tenantId) continue; // a link under another tenant than its document's
      const docLinks = linkMap.get(row.documentId) ?? new Map<string, LinkRow>();
      docLinks.set(row.entityKey, row);
      linkMap.set(row.documentId, docLinks);
    }
  } catch (error) {
    if (isMissingEntityTable(error)) return new Map();
    throw error;
  }
  if (linkMap.size === 0) return new Map();

  return new Map([...linkMap.entries()].map(([id, links]) => {
    const matches = [...links.values()];
    const total = matches.reduce((sum, match) => sum + Math.max(1, Number(match.weight) || 1), 0);
    return [id, { score: Math.min(1, total), matches: matches.map((match) => match.entity) }];
  }));
}

/** Each candidate document's tenant (by primary key): links are written under their document's tenant. */
function candidateTenants(db: ReturnType<typeof toDb>, ids: string[]): Map<string, string> {
  const rows = db.select({ id: schema.oracleDocuments.id, tenantId: schema.oracleDocuments.tenantId })
    .from(schema.oracleDocuments).where(inArray(schema.oracleDocuments.id, ids)).all();
  return new Map(rows.map((row) => [row.id, row.tenantId]));
}

function entityKeysForQuery(query: string): string[] {
  const keys = new Set(extractEntities(query).map(entityKey).filter(Boolean));

  // Acronym expansions are added as known phrases rather than recovered from the text.
  //
  // `augmentQueryWithAcronyms` appends expansions bare — `"…API and db do Application
  // Programming Interface Database"` — so `extractEntities` merges the adjacent capitalised
  // runs into one entity ("Application Programming Interface Database") whose key matches
  // nothing. Both real keys were lost, silently, and entity-link boosting simply did not
  // happen for any query containing two acronyms (#2876).
  //
  // The word/bigram loop below cannot recover them either: those phrases are trigrams and it
  // only builds adjacent pairs.
  //
  // Inserted before the loop so these survive the MAX_ENTITY_QUERY_KEYS cap — a Set keeps
  // insertion order, and these are the highest-signal keys in the query.
  for (const expansion of expansionPhrasesForText(query)) keys.add(entityKey(expansion));

  const words = query.normalize('NFKC').match(/[\p{L}\p{N}][\p{L}\p{N}._-]{2,}/gu)
    ?.map((word) => word.toLowerCase()).filter((word) => !QUERY_STOPWORDS.has(word)) ?? [];
  for (const word of words) keys.add(entityKey(word));
  for (let i = 0; i < words.length - 1; i += 1) keys.add(entityKey(`${words[i]} ${words[i + 1]}`));
  // Thai has no spaces, so the word loop above sees a whole Thai run as one word and never finds an entity
  // inside it. The thai-nlp extension adds the run's word n-grams through the query.entityKeys hook
  // (src/search/thai-query-keys.ts: Intl.Segmenter, cheap, no model on the search path).
  return [...[...keys].filter(Boolean).slice(0, MAX_ENTITY_QUERY_KEYS), ...extraQueryKeys(query).filter((k) => !keys.has(k))];
}

function isMissingEntityTable(error: unknown): boolean {
  return String(error instanceof Error ? error.message : error).includes('no such table: oracle_entity_links');
}

// Spans for ORACLE_OTEL=1 (src/telemetry/otel.ts); a no-op otherwise.
export function replaceEntityLinks(...args: Parameters<typeof replaceEntityLinksUntraced>): ReturnType<typeof replaceEntityLinksUntraced> { return span('entities.replaceLinks', () => replaceEntityLinksUntraced(...args)); }
export function entitySignalsForCandidates(...args: Parameters<typeof entitySignalsForCandidatesUntraced>): ReturnType<typeof entitySignalsForCandidatesUntraced> { return span('entities.rerankSignals', () => entitySignalsForCandidatesUntraced(...args)); }
