/**
 * Oracle v2 Logging Functions
 *
 * Refactored to use Drizzle ORM for type-safe queries.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { eq, sql } from 'drizzle-orm';
import { db, searchLog, documentAccess, learnLog, oracleDocuments } from '../db/index.ts';
import { loggedResults } from './search-log-results.ts';
import type { SearchResult } from './types.ts';
import { currentDbRequestId } from '../middleware/db-context.ts';
import { tenantIdForWrite } from '../middleware/tenant.ts';
import { errorForLog, noteRef } from '../util/log-text.ts';

/** The caller names the mode: only a known one is printed. */
const MODES = new Set(['hybrid', 'fts', 'vector']);
const quiet = new AsyncLocalStorage<true>();

/** Runs a search nobody is shown (it only measures the full list): no row in search_log or document_access, no usage count. */
export const unlogged = <T>(run: () => T): T => quiet.run(true, run);

/**
 * One search_log row: the question (read only inside its own space), the ids it returned, counts and timing.
 */
export function logSearch(
  query: string,
  type: string,
  mode: string,
  resultsCount: number,
  searchTimeMs: number,
  results: SearchResult[] = [],
  project?: string
) {
  if (quiet.getStore()) return;
  try {
    db.insert(searchLog).values({
      query,
      type,
      mode,
      resultsCount,
      searchTimeMs,
      createdAt: Date.now(),
      tenantId: tenantIdForWrite(),
      project: project || null,
      results: loggedResults(results),
    }).run();

    // The console is a file outside every space: the length of the question, never its words, nor a note's.
    console.error(`[SEARCH] ${new Date().toISOString()} request=${currentDbRequestId() ?? '-'} space=${tenantIdForWrite()} mode=${MODES.has(mode) ? mode : 'other'} query=${query.length} chars → ${resultsCount} results in ${searchTimeMs}ms`);
    results.slice(0, 5).forEach((r, i) => console.error(`    ${i + 1}. [${r.type}] score=${r.score || 'N/A'} ${noteRef(r.id)}`));

    // Log any unexpected fields
    if (results.length > 0) {
      const expectedFields = [
        'id', 'type', 'content', 'source_file', 'concepts', 'source', 'score',
        'distance', 'model', 'ftsScore', 'vectorScore', 'pointerScore', 'pointerMatches', 'entity_score',
        'entity_matches', 'entityLinkScore', 'entityLinkMatches', 'confidence', 'provenance',
        'superseded_by', 'superseded_at', 'superseded_reason',
      ];
      const firstResult = results[0] as unknown as Record<string, unknown>;
      const unknownFields = Object.keys(firstResult).filter(k => !expectedFields.includes(k));
      if (unknownFields.length > 0) {
        console.error(`  [UNKNOWN FIELDS]: ${unknownFields.join(', ')}`);
      }
    }
  } catch (e) {
    console.error('Failed to log search:', errorForLog(e));
  }
}

/**
 * Log document access
 */
export function bumpDocumentUsage(documentId: string, now = Date.now()) {
  db.update(oracleDocuments).set({
    usageCount: sql`${oracleDocuments.usageCount} + 1`,
    lastAccessedAt: now,
  }).where(eq(oracleDocuments.id, documentId)).run();
}

export function logDocumentAccess(documentId: string, accessType: string, project?: string) {
  if (quiet.getStore()) return;
  try {
    db.insert(documentAccess).values({
      documentId,
      accessType,
      createdAt: Date.now(),
      tenantId: tenantIdForWrite(),
      project: project || null,
    }).run();
  } catch (e) {
    console.error('Failed to log access:', errorForLog(e));
  }
  try {
    bumpDocumentUsage(documentId);
  } catch (e) {
    console.error('Failed to bump document usage:', errorForLog(e));
  }
}

/**
 * Log learning addition
 */
export function logLearning(documentId: string, patternPreview: string, source: string, concepts: string[], project?: string) {
  try {
    db.insert(learnLog).values({
      documentId,
      patternPreview: patternPreview.substring(0, 100),
      source: source || 'Oracle Learn',
      concepts: JSON.stringify(concepts),
      createdAt: Date.now(),
      tenantId: tenantIdForWrite(),
      project: project || null,
    }).run();
  } catch (e) {
    console.error('Failed to log learning:', errorForLog(e));
  }
}
