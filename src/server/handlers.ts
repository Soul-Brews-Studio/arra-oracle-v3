/**
 * Oracle v2 Core Request Handlers
 *
 * Partially migrated to Drizzle ORM. FTS5 operations remain as raw SQL
 * since Drizzle doesn't support virtual tables.
 */

import { normalizeFtsScore } from '../tools/search/helpers.ts';
import fs from 'fs';
import path from 'path';
import { eq, sql, or } from 'drizzle-orm';
import { db, sqlite, oracleDocuments, indexingStatus, isDbLockError } from '../db/index.ts';
import { REPO_ROOT, VECTOR_URL } from '../config.ts';

const currentRepoRoot = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;
import { logSearch, logDocumentAccess, logLearning } from './logging.ts';
import type { SearchResult, SearchResponse } from './types.ts';
import { ensureVectorStoreConnected, EMBEDDING_MODELS, getEmbeddingModels, getVectorStoreConfigByModel } from '../vector/factory.ts';
import { selectVectorSearchModelKeys } from '../vector/model-selection.ts';
import { localVectorOperations } from './vector-operations.ts';
import { detectProject } from './project-detect.ts';
import { coerceConcepts } from '../tools/learn.ts';
import { createVectorProxy } from './vector-proxy.ts';
import { buildLearningMarkdown, dateSlug, learningSlug } from '../learn/markdown.ts';
import { localNativeVectorDisabledReason, localVectorIndexMissingReason, logLocalVectorDisabled, noteLocalVectorEnabled } from '../vector/cpu-capabilities.ts';
import { isVectorSectionEnabled } from '../vector/config.ts';
import { candidatePoolSize } from '../search/retrieve-depth.ts';
import { FTS_BY_ID, FTS_CONTENT_BY_ID, FTS_DELETE_BY_ID, FTS_MATCH_CONTENT } from '../search/fts-lookup.ts';
import { countFtsMatches, FTS_COUNT_CAP } from '../search/fts-count.ts';
import { withFtsContent } from '../search/list-content.ts';
import { commonTerms } from '../search/common-terms.ts';
import { buildFtsMatchQuery } from '../search/fts-query.ts';
import { ftsContent } from '../search/fts-write.ts';
import { indexableBody } from '../indexer/frontmatter.ts';
import { onePerSourceFile } from '../search/one-per-file.ts';
import { span } from '../telemetry/otel.ts';
import { legacyFilters, needsPostFilter, projectLabel, singleType, typeLabel, withCwdProject, type SearchFilters } from '../search/filters.ts';
import { allowedDocIds, filterSql } from '../search/filters-sql.ts';
import { MAX_FILTERED_FETCH } from '../search/vector-filter.ts';
export { cosineDistanceToSimilarity } from '../vector/scoring.ts';

// Module-level proxy instance — bound to VECTOR_URL at boot. If VECTOR_URL is
// unset, this is null and the local vector adapter runs in-process (legacy
// behavior). When set, the vector leg of hybrid/vector search proxies to the
// remote service; on remote failure we fall back to FTS5-only.
const vectorProxy = createVectorProxy(VECTOR_URL);


const FTS_TOKEN_LIMIT = 8;

/**
 * Convert natural-language input into a punctuation-safe FTS5 MATCH query.
 *
 * SQLite FTS5 treats punctuation such as '.', ',', ':' or parentheses as query
 * syntax. Instead of maintaining a brittle blocklist, strip anything that is
 * not a unicode letter/number/underscore into token boundaries, quote every
 * token, and OR the terms. OR avoids the default implicit-AND behavior that
 * made multi-word recall queries overly strict.
 */
export function buildFtsQuery(query: string): string {
  // The HTTP route augments acronyms upstream, so augment=false (no double expansion).
  return buildFtsMatchQuery(query, { augment: false, tokenLimit: FTS_TOKEN_LIMIT });
}

function runFtsGet<T>(stmt: { get: (...args: any[]) => T }, args: unknown[]): T | null {
  try {
    return stmt.get(...args);
  } catch (error) {
    console.warn('[FTS5] MATCH query failed; degrading to empty keyword leg:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

function runFtsAll<T>(stmt: { all: (...args: any[]) => T[] }, args: unknown[]): T[] {
  try {
    return stmt.all(...args);
  } catch (error) {
    console.warn('[FTS5] MATCH query failed; degrading to empty keyword leg:', error instanceof Error ? error.message : String(error));
    return [];
  }
}

/**
 * Search Oracle knowledge base with hybrid search (FTS5 + Vector)
 * HTTP server can safely use the configured vector store (LanceDB by default) directly since it's not an MCP server
 */
async function handleSearchUntraced(
  query: string,
  type: string = 'all',
  limit: number = 10,
  offset: number = 0,
  mode: 'hybrid' | 'fts' | 'vector' = 'hybrid',
  project?: string,  // If set: project + universal. If null/undefined: universal only
  cwd?: string,      // Auto-detect project from cwd if project not specified
  model?: string,    // Embedding model: 'bge-m3' (default, multilingual) or 'nomic' (fast)
  tiers: readonly string[] | null = null, // named tiers: filtered inside the FTS query, not after its LIMIT
  searchFilters?: SearchFilters, // type(s), project(s), org, tag (src/search/filters.ts); replaces `type` and `project` when given
): Promise<SearchResponse & { mode?: string; warning?: string; model?: string; vectorAvailable?: boolean }> {
  // Auto-detect project from cwd when neither a project nor an org is given
  const filters = withCwdProject(searchFilters ?? legacyFilters(type, project), detectProject(cwd));
  const resolvedProject = projectLabel(filters);
  type = typeLabel(filters);
  const startTime = Date.now();
  // common terms ("oracle" in 407,911 docs) leave the OR clause when a rarer term is there: src/search/common-terms.ts
  const ftsQuery = buildFtsMatchQuery(query, { augment: false, tokenLimit: FTS_TOKEN_LIMIT, isCommon: commonTerms(sqlite) });
  const retrieveDepth = candidatePoolSize(limit);
  if (!ftsQuery) {
    return { results: [], total: 0, limit, offset, query };
  }

  let warning: string | undefined;
  const requestedMode = mode;
  let effectiveMode = mode;
  let vectorDisabledReason: string | undefined;
  let vectorIndexMissingReason: string | undefined;
  let vectorSectionDisabled = false;
  if (mode !== 'fts' && !vectorProxy) {
    // multi asks every enabled collection (#3176): FTS-only only when none of them can answer; one that cannot is skipped by the search.
    const modelsToCheck = model === 'multi' ? selectVectorSearchModelKeys('multi', getEmbeddingModels()) : [model];
    const reasons = modelsToCheck.map((modelKey) => {
      const cfg = getVectorStoreConfigByModel(modelKey);
      const disabled = localNativeVectorDisabledReason(cfg.type);
      return { disabled, missing: disabled ? undefined : localVectorIndexMissingReason(cfg) };
    });
    const blocked = model === 'multi' && !reasons.every((r) => r.disabled || r.missing) ? undefined : reasons.find((r) => r.disabled || r.missing);
    vectorDisabledReason = blocked?.disabled;
    vectorIndexMissingReason = blocked?.missing;
    if (vectorDisabledReason) {
      effectiveMode = 'fts';
      warning = `${vectorDisabledReason}; falling back to FTS5-only results`;
      logLocalVectorDisabled(vectorDisabledReason);
    } else {
      // Native gate passed — re-arm the disabled-warning latch (de-latch) so a
      // later transient disable logs afresh, not suppressed by a stale reason.
      noteLocalVectorEnabled();
      if (!isVectorSectionEnabled()) { // a silent fallback hid a disabled section for a whole ANE index
        vectorSectionDisabled = true; effectiveMode = 'fts';
        warning = 'vector search is off (vector-server.json "enabled" is not true, ORACLE_VECTOR_ENABLED unset); FTS5-only results';
      } else if (vectorIndexMissingReason) { effectiveMode = 'fts'; warning = `${vectorIndexMissingReason}; FTS5-only results`; }
    }
  }

  // FTS5 search (skip only when the effective mode is vector-only)
  let ftsResults: SearchResult[] = [];
  let ftsTotal = 0, ftsCapped = false;   // counted up to FTS_COUNT_CAP (src/search/fts-count.ts)

  // Every filter (type, project(s), org, tag) is one clause set over oracle_documents (src/search/filters-sql.ts):
  // none = every document; a project also returns the universal (project IS NULL) notes.
  // A named tier filters here too: after LIMIT, a big tier (learning, 483k rows) fills the pool and a small one gets 0 hits.
  const scoped = filterSql(filters, 'd');
  const tierFilter = tiers?.length ? ` AND d.tier IN (${tiers.map(() => '?').join(',')})` : '';
  const projectFilter = `1=1${scoped.sql} AND COALESCE(d.tenant_id, 'default') = 'default'${tierFilter}`; // tenants use handleTenantSearch
  const projectParams = [...scoped.params, ...(tiers ?? [])];

  // FTS5 search must use raw SQL (Drizzle doesn't support virtual tables)
  if (effectiveMode !== 'vector') {
    ({ total: ftsTotal, capped: ftsCapped } = countFtsMatches(sqlite, ftsQuery, projectFilter, projectParams, runFtsGet));

    const stmt = sqlite.prepare(`
      SELECT f.id, ${FTS_MATCH_CONTENT} AS content, d.type, d.source_file, d.concepts, d.project, rank as score
      FROM oracle_fts f
      JOIN oracle_documents d ON f.id = d.id
      WHERE oracle_fts MATCH ? AND ${projectFilter}
      ORDER BY rank
      LIMIT ?
    `);
    ftsResults = runFtsAll<any>(stmt, [ftsQuery, ...projectParams, retrieveDepth]).map((row: any) => ({
      id: row.id,
      type: row.type,
      content: row.content,
      source_file: row.source_file,
      concepts: JSON.parse(row.concepts || '[]'),
      project: row.project,
      source: 'fts' as const,
      score: normalizeRank(row.score)
    }));
  }

  // Vector search (skip if fts-only mode)
  let vectorResults: SearchResult[] = [];
  let remoteVectorTotal: number | undefined;
  let multiModels: Awaited<ReturnType<typeof localVectorOperations.search>>['models']; // model=multi: what each collection did
  // Tracks whether the vector leg succeeded. Stays `true` when mode === 'fts'
  // (vector wasn't asked for), flips to `false` if the proxy is enabled and
  // the remote call failed — clients use this to render a "vector down" hint
  // while still getting FTS5 results.
  let vectorAvailable = !vectorSectionDisabled && !vectorDisabledReason && !vectorIndexMissingReason;

  // VECTOR_URL set → route the vector leg through the remote service.
  // FTS5 always runs locally above. If the proxy fails we return whatever FTS5
  // produced and set vectorAvailable: false (per VECTOR_FALLBACK = 'fts5').
  if (effectiveMode !== 'fts' && vectorProxy) {
    const remote = await vectorProxy.search({
      q: query,
      type: singleType(filters),
      limit: needsPostFilter(filters) && filters.projects.length !== 1 ? Math.min(retrieveDepth * 3, MAX_FILTERED_FETCH) : retrieveDepth,
      offset: 0,
      mode: 'vector',
      project: filters.projects.length === 1 ? filters.projects[0] : undefined,
      cwd: filters.projects.length || filters.orgs.length ? undefined : cwd,
      model,
    });
    if (remote) {
      // The remote service knows one project and one type; every filter is checked here, against the local rows.
      const remoteHits = remote.results || [];
      const remoteCovers = !filters.orgs.length && !filters.tags.length && filters.types.length <= 1 && filters.projects.length <= 1;
      const keep = !remoteCovers ? allowedDocIds(sqlite, remoteHits.map((r) => r.id), undefined, filters) : null;
      vectorResults = (keep ? remoteHits.filter((r) => keep.has(r.id)) : remoteHits).slice(0, retrieveDepth);
      if (typeof remote.total === 'number') remoteVectorTotal = remote.total;
    } else {
      vectorAvailable = false;
      warning = 'Vector proxy unavailable — FTS5-only results';
    }
  } else if (effectiveMode !== 'fts') {
    try {
      const vector = await localVectorOperations.search({
        query,
        type: singleType(filters),
        limit: retrieveDepth,
        project: filters.projects.length === 1 ? filters.projects[0] : null,
        filters,
        model,
      });
      vectorResults = vector.results;
      multiModels = vector.models;
      if (vectorResults.length > 0) {
        console.log(`[Vector] ${vectorResults.length} results, top scores: ${vectorResults.slice(0, 3).map(r => r.score?.toFixed(3))}`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error('[Vector Search Error]', msg);
      if (!warning) warning = `Vector search error: ${msg}`;
    }
  }

  // Combine results using hybrid ranking
  const combined = combineSearchResults(ftsResults, vectorResults);
  // For vector-only mode, ftsTotal is 0 and combined.length is just top-N,
  // so use the vector collection count as the total for accurate display
  let total = Math.max(ftsTotal, combined.length);
  if (requestedMode === 'vector' && vectorProxy && remoteVectorTotal !== undefined) {
    total = remoteVectorTotal;
  } else if (requestedMode === 'vector' && vectorResults.length > 0) {
    try {
      const client = await ensureVectorStoreConnected(model && EMBEDDING_MODELS[model] ? model : undefined);
      const stats = await client.getStats();
      if (stats.count > 0) total = stats.count;
    } catch (error) {
      console.warn('[Hybrid] getStats for vector-only total failed:', error instanceof Error ? error.message : String(error));
    }
  }

  // Apply pagination (best chunk per file first, #3103)
  const results = onePerSourceFile(combined).slice(offset, offset + limit);

  // Log search
  const searchTime = Date.now() - startTime;
  logSearch(query, type, requestedMode, total, searchTime, results, resolvedProject ?? undefined);
  results.forEach(r => logDocumentAccess(r.id, 'search', resolvedProject ?? undefined));

  return {
    results,
    total,
    ...(ftsCapped && total === FTS_COUNT_CAP ? { totalCapped: true } : {}),
    offset,
    limit,
    mode: requestedMode,
    ...(model === 'multi' ? { model: 'multi', ...(multiModels ? { models: multiModels } : {}) } : model && EMBEDDING_MODELS[model] ? { model } : {}),
    ...(requestedMode !== 'fts' ? { vectorAvailable } : {}),
    ...(warning && { warning })
  };
}

/**
 * FTS5 bm25 rank -> 0-1, higher = better. bm25 is negative and MORE negative is a BETTER match. The old
 * `1 / (1 + |rank|)` gave the strongest match the LOWEST score, and fusion sorts descending, so HTTP search
 * buried its best keyword hit (PR #3029's root cause, still live on delta 2026-11-30). One normalizer with MCP.
 */
const normalizeRank = normalizeFtsScore;

/**
 * Combine FTS and vector results with rank-fusion hybrid scoring.
 *
 * Raw FTS rank and vector similarity are not calibrated to the same scale. Use
 * each leg's normalized score plus reciprocal rank, then boost overlap. This
 * keeps strong keyword-only hits visible while still letting semantic-only
 * vector hits fill gaps in natural-language recall.
 */
function combineSearchResults(fts: SearchResult[], vector: SearchResult[]): SearchResult[] {
  const seen = new Map<string, SearchResult>();

  const addScore = (base: number | undefined, rank: number, scoreWeight: number, rankWeight: number) => {
    const score = Math.max(0, Math.min(1, base ?? 0));
    return score * scoreWeight + (1 / (rank + 1)) * rankWeight;
  };

  fts.forEach((r, index) => {
    seen.set(r.id, {
      ...r,
      score: addScore(r.score, index, 0.7, 0.3),
    });
  });

  vector.forEach((r, index) => {
    const vectorScore = addScore(r.score, index, 0.65, 0.35);
    const existing = seen.get(r.id);
    if (existing) {
      seen.set(r.id, {
        ...existing,
        score: Math.min(1, (existing.score || 0) + vectorScore + 0.12),
        source: 'hybrid' as const,
        distance: r.distance,
        model: r.model,
        ...(r.models ? { models: r.models, ranks: r.ranks } : {}),
      });
    } else {
      seen.set(r.id, {
        ...r,
        score: vectorScore,
      });
    }
  });

  return Array.from(seen.values()).sort((a, b) => (b.score || 0) - (a.score || 0));
}

/**
 * Get random wisdom
 */
export function handleReflect() {
  try {
    // Get random document using Drizzle
    const randomDoc = db.select({
      id: oracleDocuments.id,
      type: oracleDocuments.type,
      sourceFile: oracleDocuments.sourceFile,
      concepts: oracleDocuments.concepts
    })
      .from(oracleDocuments)
      .where(or(
        eq(oracleDocuments.type, 'principle'),
        eq(oracleDocuments.type, 'learning')
      ))
      .orderBy(sql`RANDOM()`)
      .limit(1)
      .get();

    if (!randomDoc) {
      return { error: 'No documents found' };
    }

    // Get content from FTS (must use raw SQL)
    const content = sqlite.prepare(FTS_CONTENT_BY_ID).get(randomDoc.id) as { content: string } | undefined;

    if (!content) {
      return { error: 'Document content not found in FTS index' };
    }

    return {
      id: randomDoc.id,
      type: randomDoc.type,
      content: content.content,
      source_file: randomDoc.sourceFile,
      concepts: JSON.parse(randomDoc.concepts || '[]')
    };
  } catch (err) {
    if (isDbLockError(err)) {
      return {
        id: null,
        type: 'principle',
        content: 'Oracle is indexing — please wait...',
        source_file: null,
        concepts: [],
        indexing: true,
      };
    }
    throw err;
  }
}

/**
 * List all documents (browse without search)
 * @param groupByFile - if true, dedupe by source_file (show one entry per file)
 *
 * Note: Uses raw SQL for FTS JOIN since Drizzle doesn't support virtual tables.
 * Count queries use Drizzle where possible.
 */
export function handleList(type: string = 'all', limit: number = 10, offset: number = 0, groupByFile: boolean = true): SearchResponse {
  // Validate
  if (limit < 1 || limit > 100) limit = 10;
  if (offset < 0) offset = 0;

  if (groupByFile) {
    // Group by source_file to avoid duplicate entries from same file
    if (type === 'all') {
      // Count distinct files using Drizzle
      const countResult = db.select({ total: sql<number>`count(distinct ${oracleDocuments.sourceFile})` })
        .from(oracleDocuments)
        .get();
      const total = countResult?.total || 0;

      // Need raw SQL for FTS JOIN with GROUP BY
      // The page is picked from oracle_documents alone; its text is read for these ids only (list-content.ts).
      const stmt = sqlite.prepare(`
        SELECT d.id, d.type, d.source_file, d.concepts, d.project, MAX(d.indexed_at) as indexed_at
        FROM oracle_documents d
        GROUP BY d.source_file
        ORDER BY indexed_at DESC
        LIMIT ? OFFSET ?
      `);
      const results = withFtsContent(sqlite, stmt.all(limit, offset) as Array<{ id: string }>).map((row: any) => ({
        id: row.id,
        type: row.type,
        content: row.content || '',
        source_file: row.source_file,
        concepts: row.concepts ? JSON.parse(row.concepts) : [],
        project: row.project,
        indexed_at: row.indexed_at
      }));

      return { results, total, offset, limit };
    } else {
      // Count distinct files for type using Drizzle
      const countResult = db.select({ total: sql<number>`count(distinct ${oracleDocuments.sourceFile})` })
        .from(oracleDocuments)
        .where(eq(oracleDocuments.type, type))
        .get();
      const total = countResult?.total || 0;

      // Need raw SQL for FTS JOIN with GROUP BY
      const stmt = sqlite.prepare(`
        SELECT d.id, d.type, d.source_file, d.concepts, d.project, MAX(d.indexed_at) as indexed_at
        FROM oracle_documents d
        WHERE d.type = ?
        GROUP BY d.source_file
        ORDER BY indexed_at DESC
        LIMIT ? OFFSET ?
      `);
      const results = withFtsContent(sqlite, stmt.all(type, limit, offset) as Array<{ id: string }>).map((row: any) => ({
        id: row.id,
        type: row.type,
        content: row.content || '',
        source_file: row.source_file,
        concepts: JSON.parse(row.concepts || '[]'),
        project: row.project,
        indexed_at: row.indexed_at
      }));

      return { results, total, offset, limit };
    }
  }

  // Original behavior without grouping
  if (type === 'all') {
    // Count using Drizzle
    const countResult = db.select({ total: sql<number>`count(*)` })
      .from(oracleDocuments)
      .get();
    const total = countResult?.total || 0;

    // Need raw SQL for FTS JOIN
    const stmt = sqlite.prepare(`
      SELECT d.id, d.type, d.source_file, d.concepts, d.project, d.indexed_at, f.content
      FROM oracle_documents d
      JOIN ${FTS_BY_ID} f ON d.id = f.id
      ORDER BY d.indexed_at DESC
      LIMIT ? OFFSET ?
    `);
    const results = stmt.all(limit, offset).map((row: any) => ({
      id: row.id,
      type: row.type,
      content: row.content || '',
      source_file: row.source_file,
      concepts: row.concepts ? JSON.parse(row.concepts) : [],
      project: row.project,
      indexed_at: row.indexed_at
    }));

    return { results, total, offset, limit };
  } else {
    // Count using Drizzle
    const countResult = db.select({ total: sql<number>`count(*)` })
      .from(oracleDocuments)
      .where(eq(oracleDocuments.type, type))
      .get();
    const total = countResult?.total || 0;

    // Need raw SQL for FTS JOIN
    const stmt = sqlite.prepare(`
      SELECT d.id, d.type, d.source_file, d.concepts, d.project, d.indexed_at, f.content
      FROM oracle_documents d
      JOIN ${FTS_BY_ID} f ON d.id = f.id
      WHERE d.type = ?
      ORDER BY d.indexed_at DESC
      LIMIT ? OFFSET ?
    `);
    const results = stmt.all(type, limit, offset).map((row: any) => ({
      id: row.id,
      type: row.type,
      content: row.content,
      source_file: row.source_file,
      concepts: JSON.parse(row.concepts || '[]'),
      project: row.project,
      indexed_at: row.indexed_at
    }));

    return { results, total, offset, limit };
  }
}

/**
 * Get database statistics
 */
function handleStatsUntraced(dbPath: string) {
  // Total documents using Drizzle
  const totalDocsResult = db.select({ count: sql<number>`count(*)` })
    .from(oracleDocuments)
    .get();
  const totalDocs = totalDocsResult?.count || 0;

  // Count by type using Drizzle
  const byTypeResults = db.select({
    type: oracleDocuments.type,
    count: sql<number>`count(*)`
  })
    .from(oracleDocuments)
    .groupBy(oracleDocuments.type)
    .all();

  // Get last indexed timestamp using Drizzle
  const lastIndexedResult = db.select({ lastIndexed: sql<number | null>`max(${oracleDocuments.indexedAt})` })
    .from(oracleDocuments)
    .get();

  const lastIndexedDate = lastIndexedResult?.lastIndexed
    ? new Date(lastIndexedResult.lastIndexed).toISOString()
    : null;

  // Calculate age in hours
  const indexAgeHours = lastIndexedResult?.lastIndexed
    ? (Date.now() - lastIndexedResult.lastIndexed) / (1000 * 60 * 60)
    : null;

  // Get indexing status using Drizzle
  let idxStatus = { is_indexing: false, progress_current: 0, progress_total: 0, completed_at: null as number | null };
  try {
    const status = db.select({
      isIndexing: indexingStatus.isIndexing,
      progressCurrent: indexingStatus.progressCurrent,
      progressTotal: indexingStatus.progressTotal,
      completedAt: indexingStatus.completedAt
    })
      .from(indexingStatus)
      .where(eq(indexingStatus.id, 1))
      .get();

    if (status) {
      idxStatus = {
        is_indexing: status.isIndexing === 1,
        progress_current: status.progressCurrent || 0,
        progress_total: status.progressTotal || 0,
        completed_at: status.completedAt
      };
    }
  } catch (e) {
    // Table doesn't exist yet, use defaults
  }

  // Unique files by type (deduped by source_file)
  const uniqueByType = db.select({
    type: oracleDocuments.type,
    count: sql<number>`count(DISTINCT ${oracleDocuments.sourceFile})`
  })
    .from(oracleDocuments)
    .groupBy(oracleDocuments.type)
    .all();

  return {
    total: totalDocs,
    by_type: byTypeResults.reduce((acc, row) => ({ ...acc, [row.type]: row.count }), {}),
    by_type_files: uniqueByType.reduce((acc, row) => ({ ...acc, [row.type]: row.count }), {}),
    last_indexed: lastIndexedDate,
    index_age_hours: indexAgeHours ? Math.round(indexAgeHours * 10) / 10 : null,
    is_stale: indexAgeHours ? indexAgeHours > 24 : true,
    is_indexing: idxStatus.is_indexing,
    indexing_progress: idxStatus.is_indexing ? {
      current: idxStatus.progress_current,
      total: idxStatus.progress_total,
      percent: idxStatus.progress_total > 0
        ? Math.round((idxStatus.progress_current / idxStatus.progress_total) * 100)
        : 0
    } : null,
    indexing_completed_at: idxStatus.completed_at,
    database: dbPath
  };
}

/**
 * Get knowledge graph data
 * Accepts `limit` per type (default 200, max 500).
 * Links capped at 5000 (frontend caps at 3000 anyway).
 */
export function handleGraph(limitPerType = 310) {
  const perType = Math.min(Math.max(limitPerType, 10), 500);

  const selectFields = {
    id: oracleDocuments.id,
    type: oracleDocuments.type,
    sourceFile: oracleDocuments.sourceFile,
    concepts: oracleDocuments.concepts,
    project: oracleDocuments.project
  };

  // Get random sample from each type
  const principles = db.select(selectFields)
    .from(oracleDocuments)
    .where(eq(oracleDocuments.type, 'principle'))
    .orderBy(sql`RANDOM()`)
    .limit(perType)
    .all();

  const learnings = db.select(selectFields)
    .from(oracleDocuments)
    .where(eq(oracleDocuments.type, 'learning'))
    .orderBy(sql`RANDOM()`)
    .limit(perType)
    .all();

  const retros = db.select(selectFields)
    .from(oracleDocuments)
    .where(eq(oracleDocuments.type, 'retro'))
    .orderBy(sql`RANDOM()`)
    .limit(perType)
    .all();

  const docs = [...principles, ...learnings, ...retros];

  // Build nodes
  const nodes = docs.map(doc => ({
    id: doc.id,
    type: doc.type,
    source_file: doc.sourceFile,
    project: doc.project,
    concepts: JSON.parse(doc.concepts || '[]')
  }));

  // Build links based on shared concepts (require 2+ shared for stronger connections)
  const links: { source: string; target: string; weight: number }[] = [];
  const MAX_LINKS = 5000;

  // Pre-compute concept sets
  const conceptSets = nodes.map(n => new Set(n.concepts));

  for (let i = 0; i < nodes.length && links.length < MAX_LINKS; i++) {
    for (let j = i + 1; j < nodes.length && links.length < MAX_LINKS; j++) {
      const sharedCount = nodes[j].concepts.filter((c: string) => conceptSets[i].has(c)).length;

      if (sharedCount >= 1) {
        links.push({
          source: nodes[i].id,
          target: nodes[j].id,
          weight: sharedCount
        });
      }
    }
  }

  return { nodes, links };
}


/**
 * Add new pattern/learning to knowledge base
 * @param origin - 'mother' | 'arthur' | 'volt' | 'human' (null = universal)
 * @param project - ghq-style project path (null = universal)
 * @param cwd - Auto-detect project from cwd if project not specified
 */
/**
 * Persist a learning-type document: write .md file, insert row in oracle_documents + FTS.
 * Shared by handleLearn so every learning-type write takes the same path post-#867.
 */
export function persistLearningDoc(opts: {
  pattern: string;
  subdir: string;          // e.g. 'ψ/memory/learnings' or 'ψ/memory/session-summaries'
  filename: string;        // base filename, e.g. '2026-04-19_my-slug.md' or '<session-id>.md'
  id: string;              // document id
  concepts?: string[];
  source?: string;         // display + logging
  origin?: string | null;  // 'mother' | 'arthur' | 'volt' | 'human' | null
  project?: string | null;
  createdBy?: string;      // oracle_documents.created_by
  footer?: string;         // footer line under the content, e.g. '*Added via Oracle Learn*'
}): { file: string; id: string } {
  const { pattern, subdir, filename, id } = opts;
  const now = new Date();

  const dir = path.join(currentRepoRoot(), subdir);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, filename);

  if (fs.existsSync(filePath)) {
    throw new Error(`File already exists: ${filename}`);
  }

  const title = pattern.split('\n')[0].substring(0, 80);
  const conceptsList = coerceConcepts(opts.concepts);
  const frontmatter = buildLearningMarkdown({
    id,
    pattern,
    title,
    concepts: conceptsList,
    createdAt: now,
    source: opts.source,
    project: opts.project,
    footer: opts.footer,
  });

  fs.writeFileSync(filePath, frontmatter, 'utf-8');

  const sourceFile = `${subdir}/${filename}`;

  db.insert(oracleDocuments).values({
    id,
    type: 'learning',
    sourceFile,
    concepts: JSON.stringify(conceptsList),
    createdAt: now.getTime(),
    updatedAt: now.getTime(),
    indexedAt: now.getTime(),
    origin: opts.origin || null,
    project: opts.project || null,
    createdBy: opts.createdBy || 'oracle_learn',
  }).run();

  // FTS5 has no unique constraint on id — delete-then-insert to be idempotent.
  sqlite.prepare(FTS_DELETE_BY_ID).run(id);
  // Index the body; the frontmatter is metadata and stays in the file (#3026).
  sqlite.prepare(`
    INSERT INTO oracle_fts (id, content, concepts)
    VALUES (?, ?, ?)
  `).run(id, ftsContent(sqlite, id, indexableBody(frontmatter)), conceptsList.join(' '));

  logLearning(id, pattern, opts.source || 'Oracle Learn', conceptsList);

  return { file: sourceFile, id };
}

export function handleLearn(
  pattern: string,
  source?: string,
  concepts?: string[],
  origin?: string,
  project?: string,
  cwd?: string
) {
  const resolvedProject = (project ?? detectProject(cwd))?.toLowerCase() ?? null;
  const d = new Date();
  const dateStr = dateSlug(d);

  // PR #2838 (issue #2819) replaced the inline slug copy in `src/tools/learn.ts` — the
  // MCP path — with `learningSlug`, and touched no other file. This one, the HTTP
  // POST /api/learn path, kept its own copy, so a Thai learning saved over HTTP still
  // produced `<date>_.md` long after the same bug was fixed for the tool. The route has
  // already run `normalizeLearningPattern` on the body, so going through `learningSlug`
  // re-normalises an identical string rather than changing the input.
  const slug = learningSlug(pattern);

  // On slug collision (same date + same first-50-char prefix), append -2, -3, …
  // until unique. Prevents 500s when two writes share a slug within one day
  // (e.g. repeated hot-write snapshots from the same agent).
  const subdir = 'ψ/memory/learnings';
  const learningsDir = path.join(currentRepoRoot(), subdir);
  let uniqueSlug = slug;
  let suffix = 2;
  while (fs.existsSync(path.join(learningsDir, `${dateStr}_${uniqueSlug}.md`))) {
    uniqueSlug = `${slug}-${suffix}`;
    suffix++;
  }

  const { file, id } = persistLearningDoc({
    pattern,
    subdir,
    filename: `${dateStr}_${uniqueSlug}.md`,
    id: `learning_${dateStr}_${uniqueSlug}`,
    concepts,
    source,
    origin,
    project: resolvedProject,
    createdBy: 'oracle_learn',
  });

  return { success: true, file, id };
}

// Spans for ORACLE_OTEL=1 (src/telemetry/otel.ts); a no-op otherwise.
export function handleSearch(...args: Parameters<typeof handleSearchUntraced>): ReturnType<typeof handleSearchUntraced> { return span('search.handleSearch', () => handleSearchUntraced(...args)); }
export function handleStats(...args: Parameters<typeof handleStatsUntraced>): ReturnType<typeof handleStatsUntraced> { return span('stats.handleStats', () => handleStatsUntraced(...args)); }
