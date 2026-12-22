/**
 * Oracle v2 Logging Functions
 *
 * Refactored to use Drizzle ORM for type-safe queries.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { eq, sql } from 'drizzle-orm';
import { db, searchLog, documentAccess, learnLog, oracleDocuments } from '../db/index.ts';
import type { SearchResult } from './types.ts';
import { tenantIdForWrite } from '../middleware/tenant.ts';

const quiet = new AsyncLocalStorage<true>();

/** Runs a search nobody is shown (it only measures the full list): no row in search_log or document_access, no usage count. */
export const unlogged = <T>(run: () => T): T => quiet.run(true, run);

/**
 * Log search query with full details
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
    // Every returned id (up to 50) so "returned, then read" can be matched; a snippet only for the top 5.
    const resultsJson = results.length > 0
      ? JSON.stringify(results.slice(0, 50).map((r, i) => ({
          id: r.id,
          type: r.type,
          score: r.score,
          ...(i < 5 ? { snippet: r.content?.substring(0, 100) } : {}),
        })))
      : null;

    db.insert(searchLog).values({
      query,
      type,
      mode,
      resultsCount,
      searchTimeMs,
      createdAt: Date.now(),
      tenantId: tenantIdForWrite(),
      project: project || null,
      results: resultsJson,
    }).run();

    // Comprehensive console logging
    console.error(`\n${'='.repeat(60)}`);
    console.error(`[SEARCH] ${new Date().toISOString()}`);
    if (project) console.error(`  Project: ${project}`);
    console.error(`  Query: "${query}"`);
    console.error(`  Type: ${type} | Mode: ${mode}`);
    console.error(`  Results: ${resultsCount} in ${searchTimeMs}ms`);

    if (results.length > 0) {
      console.error(`  Top Results:`);
      results.slice(0, 5).forEach((r, i) => {
        console.error(`    ${i + 1}. [${r.type}] score=${r.score || 'N/A'} id=${r.id}`);
        console.error(`       ${r.content?.substring(0, 80)}...`);
      });
    }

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
    console.error(`${'='.repeat(60)}\n`);
  } catch (e) {
    console.error('Failed to log search:', e);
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
    console.error('Failed to log access:', e);
  }
  try {
    bumpDocumentUsage(documentId);
  } catch (e) {
    console.error('Failed to bump document usage:', e);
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
    console.error('Failed to log learning:', e);
  }
}
