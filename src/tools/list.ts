/**
 * Oracle List Handler
 *
 * List documents without search query, with pagination and type filtering.
 */

import { and, eq, sql } from 'drizzle-orm';
import { oracleDocuments } from '../db/schema.ts';
import { spaceIs } from '../db/space-spellings.ts';
import type { ToolContext, ToolResponse, OracleListInput } from './types.ts';
import { readTenantId, tenantSql } from '../middleware/tenant.ts';
import { filterResultsAsOf, parseAsOf } from '../search/bitemporal.ts';
import { asOfResponse } from '../routes/search/asof.ts';
import { FTS_BY_ID } from '../search/fts-lookup.ts';
import { indexableBody } from '../indexer/frontmatter.ts';
import { openRow, openRows } from '@/indexer/closed-notes.ts';

export const listToolDef = {
  name: 'oracle_list',
  description: 'List all documents in Oracle knowledge base. Browse without searching - useful for exploring what knowledge exists. Supports pagination and type filtering.',
  inputSchema: {
    type: 'object',
    properties: {
      type: {
        type: 'string',
        enum: ['principle', 'pattern', 'learning', 'retro', 'all'],
        description: 'Filter by document type',
        default: 'all'
      },
      limit: {
        type: 'number',
        description: 'Maximum number of documents to return (1-100)',
        default: 10
      },
      offset: {
        type: 'number',
        description: 'Number of documents to skip (for pagination)',
        default: 0
      },
      asOf: {
        type: 'string',
        description: 'Valid-time timestamp for historical browse, e.g. 2026-06-17T00:00:00Z'
      }
    },
    required: []
  }
};

function parseConcepts(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return raw.split(',').map((item) => item.trim()).filter(Boolean);
  }
}

function inputObject(input: OracleListInput): Record<string, unknown> {
  return input && typeof input === 'object' ? input as Record<string, unknown> : {};
}

function integerInput(raw: unknown, fallback: number, name: 'limit' | 'offset'): number {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'number' || Number.isNaN(raw)) throw new Error(`${name} must be a number`);
  if (!Number.isSafeInteger(raw)) throw new Error(`${name} must be an integer`);
  return raw;
}

export async function handleList(ctx: ToolContext, input: OracleListInput): Promise<ToolResponse> {
  const raw = inputObject(input);
  const type = raw.type ?? 'all';
  if (typeof type !== 'string') throw new Error('type must be a string');
  const limit = integerInput(raw.limit, 10, 'limit');
  const offset = integerInput(raw.offset, 0, 'offset');
  const asOf = parseAsOf(typeof raw.asOf === 'string' ? raw.asOf : undefined);
  if (!asOf.ok) throw new Error(asOf.error);

  if (limit < 1 || limit > 100) {
    throw new Error('limit must be between 1 and 100');
  }
  if (offset < 0) {
    throw new Error('offset must be >= 0');
  }

  const validTypes = ['principle', 'pattern', 'learning', 'retro', 'all'];
  if (!validTypes.includes(type)) {
    throw new Error(`Invalid type: ${type}. Must be one of: ${validTypes.join(', ')}`);
  }

  const tenantId = readTenantId();
  const countWhere = and(type === 'all' ? undefined : eq(oracleDocuments.type, type), tenantId ? spaceIs(oracleDocuments.tenantId, tenantId) : undefined, openRow(ctx.db));
  const countQuery = ctx.db.select({ total: sql<number>`count(*)` }).from(oracleDocuments);
  const countResult = countWhere ? countQuery.where(countWhere).get() : countQuery.get();
  const total = countResult?.total ?? 0;

  const tenantFilter = tenantSql('d'), open = openRows(ctx.sqlite);
  const listStmt = type === 'all'
    ? ctx.sqlite.prepare(`
        SELECT d.id, d.type, d.source_file, d.concepts, d.indexed_at, f.content
        FROM oracle_documents d
        JOIN ${FTS_BY_ID} f ON d.id = f.id
        WHERE 1=1 ${tenantFilter.clause}${open}
        ORDER BY d.indexed_at DESC
        LIMIT ? OFFSET ?
      `)
    : ctx.sqlite.prepare(`
        SELECT d.id, d.type, d.source_file, d.concepts, d.indexed_at, f.content
        FROM oracle_documents d
        JOIN ${FTS_BY_ID} f ON d.id = f.id
        WHERE d.type = ? ${tenantFilter.clause}${open}
        ORDER BY d.indexed_at DESC
        LIMIT ? OFFSET ?
      `);

  const rows = type === 'all'
    ? listStmt.all(...tenantFilter.params, limit, offset)
    : listStmt.all(type, ...tenantFilter.params, limit, offset);

  const documents = (rows as any[]).map((row) => ({
    id: row.id,
    type: row.type,
    title: indexableBody(row.content).split('\n')[0].substring(0, 80), // never `---` (#3026)
    content: row.content.substring(0, 500),
    source_file: row.source_file,
    concepts: parseConcepts(row.concepts),
    indexed_at: row.indexed_at,
  }));
  const filtered = filterResultsAsOf(ctx.sqlite, documents, asOf.value, tenantId);

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({ documents: filtered, total: asOf.value ? filtered.length : total, limit, offset, type, ...asOfResponse(asOf.value) }, null, 2)
    }]
  };
}
