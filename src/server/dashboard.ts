/**
 * Oracle v2 Dashboard Handlers
 *
 * Refactored to use Drizzle ORM for type-safe queries.
 */

import { sql, gt, and, gte, lt, desc, eq, type SQL } from 'drizzle-orm';
import { db, oracleDocuments, searchLog, learnLog } from '../db/index.ts';
import type { DashboardSummary, DashboardActivity, DashboardGrowth } from './types.ts';
import { activeTenantId } from '../middleware/tenant.ts';
import { parseConceptList, safeIsoTime } from '../dashboard/normalize.ts';
import { cachedDashboardConcepts } from '../dashboard/cached-concepts.ts';

const DAY_MS = 24 * 60 * 60 * 1000;


type TenantTable = { tenantId: unknown };

function scoped<T extends TenantTable>(table: T, condition?: SQL): SQL {
  const tenantFilter = eq(table.tenantId as never, activeTenantId());
  return condition ? and(condition, tenantFilter)! : tenantFilter;
}

/**
 * Dashboard summary - aggregated stats for the dashboard
 */
export function handleDashboardSummary(): DashboardSummary {
  // Document counts
  const docScope = scoped(oracleDocuments);
  const totalDocsQuery = db.select({ count: sql<number>`count(*)` }).from(oracleDocuments);
  const totalDocsResult = (docScope ? totalDocsQuery.where(docScope) : totalDocsQuery).get();
  const totalDocs = totalDocsResult?.count || 0;

  const byTypeQuery = db.select({
    type: oracleDocuments.type,
    count: sql<number>`count(*)`
  })
    .from(oracleDocuments)
    .$dynamic();
  const byTypeResults = (docScope ? byTypeQuery.where(docScope) : byTypeQuery)
    .groupBy(oracleDocuments.type)
    .all();

  // Concept totals read every document's concepts: counted on the worker, never here (src/dashboard/cached-concepts.ts).
  const concepts = cachedDashboardConcepts(activeTenantId());

  // Activity counts (last 7 days)
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

  let searches7d = 0;
  let learnings7d = 0;

  try {
    const searchResult = db.select({ count: sql<number>`count(*)` })
      .from(searchLog)
      .where(scoped(searchLog, gt(searchLog.createdAt, sevenDaysAgo)))
      .get();
    searches7d = searchResult?.count || 0;
  } catch {}

  try {
    const learnResult = db.select({ count: sql<number>`count(*)` })
      .from(learnLog)
      .where(scoped(learnLog, gt(learnLog.createdAt, sevenDaysAgo)))
      .get();
    learnings7d = learnResult?.count || 0;
  } catch {}

  // Health status
  const lastIndexedQuery = db.select({ lastIndexed: sql<number | null>`max(${oracleDocuments.indexedAt})` }).from(oracleDocuments);
  const lastIndexedResult = (docScope ? lastIndexedQuery.where(docScope) : lastIndexedQuery).get();

  return {
    documents: {
      total: totalDocs,
      by_type: byTypeResults.reduce((acc, row) => ({ ...acc, [row.type]: row.count }), {})
    },
    concepts,
    activity: {
      searches_7d: searches7d,
      learnings_7d: learnings7d
    },
    health: {
      fts_status: totalDocs > 0 ? 'healthy' : 'empty',
      last_indexed: lastIndexedResult?.lastIndexed
        ? new Date(lastIndexedResult.lastIndexed).toISOString()
        : null
    }
  };
}

/**
 * Dashboard activity - recent consultations, searches, learnings
 */
export function handleDashboardActivity(days: number = 7): DashboardActivity {
  const since = Date.now() - days * 24 * 60 * 60 * 1000;

  // Recent searches
  let searches: DashboardActivity['searches'] = [];
  try {
    const rows = db.select({
      query: searchLog.query,
      type: searchLog.type,
      resultsCount: searchLog.resultsCount,
      searchTimeMs: searchLog.searchTimeMs,
      createdAt: searchLog.createdAt
    })
      .from(searchLog)
      .where(scoped(searchLog, gt(searchLog.createdAt, since)))
      .orderBy(desc(searchLog.createdAt))
      .limit(20)
      .all();

    searches = rows.map(row => ({
      query: row.query.substring(0, 100),
      type: row.type,
      results_count: row.resultsCount,
      search_time_ms: row.searchTimeMs,
      created_at: safeIsoTime(row.createdAt)
    }));
  } catch {}

  // Recent learnings
  let learnings: DashboardActivity['learnings'] = [];
  try {
    const rows = db.select({
      documentId: learnLog.documentId,
      patternPreview: learnLog.patternPreview,
      source: learnLog.source,
      concepts: learnLog.concepts,
      createdAt: learnLog.createdAt
    })
      .from(learnLog)
      .where(scoped(learnLog, gt(learnLog.createdAt, since)))
      .orderBy(desc(learnLog.createdAt))
      .limit(20)
      .all();

    learnings = rows.map(row => ({
      document_id: row.documentId,
      pattern_preview: row.patternPreview,
      source: row.source,
      concepts: parseConceptList(row.concepts),
      created_at: safeIsoTime(row.createdAt)
    }));
  } catch {}

  return { searches, learnings, days };
}

/**
 * Dashboard growth - documents and activity over time
 */
export function handleDashboardGrowth(period: string = 'week'): DashboardGrowth {
  const daysMap: Record<string, number> = {
    week: 7,
    month: 30,
    quarter: 90
  };
  const days = daysMap[period] || 7;
  const start = Date.now() - days * DAY_MS;
  const end = start + days * DAY_MS;

  // One grouped pass per table, not one count per day: each daily count walked every tenant document, because no
  // index covered created_at (7, 30 or 90 walks per call, on the server thread). idx_documents_tenant_created
  // (migration 0045) makes the pass a range scan over the window only.
  const documents = dailyCounts(oracleDocuments, start, end);
  let searches = new Map<number, number>();
  try { searches = dailyCounts(searchLog, start, end); } catch {}

  const data: DashboardGrowth['data'] = Array.from({ length: days }, (_, day) => ({
    date: new Date(start + day * DAY_MS).toISOString().split('T')[0],
    documents: documents.get(day) ?? 0,
    searches: searches.get(day) ?? 0,
  }));
  return { period, days, data };
}

/** Rows per day in [start, end), keyed by day index from `start`. */
function dailyCounts(table: typeof oracleDocuments | typeof searchLog, start: number, end: number): Map<number, number> {
  const day = sql<number>`cast((${table.createdAt} - ${start}) / ${DAY_MS} as integer)`;
  const rows = db.select({ day, count: sql<number>`count(*)` })
    .from(table as typeof oracleDocuments)
    .where(scoped(table, and(gte(table.createdAt, start), lt(table.createdAt, end))))
    .groupBy(day)
    .all();
  return new Map(rows.map((row) => [Number(row.day), row.count]));
}
