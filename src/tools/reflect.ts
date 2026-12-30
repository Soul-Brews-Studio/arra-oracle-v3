/**
 * Oracle Reflect Handler
 *
 * Return random wisdom from the knowledge base.
 */

import { and, eq, sql, inArray } from 'drizzle-orm';
import { oracleDocuments } from '../db/schema.ts';
import { readTenantId } from '../middleware/tenant.ts';
import { parseConcepts } from '../search/query.ts';
import { FTS_CONTENT_BY_ID } from '../search/fts-lookup.ts';
import type { ToolContext, ToolResponse, OracleReflectInput } from './types.ts';
import { openRow } from '@/indexer/closed-notes.ts';

export const reflectToolDef = {
  name: 'oracle_reflect',
  description: 'Get a random principle or learning for reflection. Use this for periodic wisdom or to align with Oracle philosophy.',
  inputSchema: {
    type: 'object',
    properties: {}
  }
};

export async function handleReflect(ctx: ToolContext, _input: OracleReflectInput): Promise<ToolResponse> {
  const tenantId = readTenantId();
  const typeFilter = inArray(oracleDocuments.type, ['principle', 'learning']);
  const randomDoc = ctx.db.select({
    id: oracleDocuments.id,
    type: oracleDocuments.type,
    sourceFile: oracleDocuments.sourceFile,
    concepts: oracleDocuments.concepts,
  })
    .from(oracleDocuments)
    .where(and(typeFilter, tenantId ? eq(oracleDocuments.tenantId, tenantId) : undefined, openRow(ctx.db)))
    .orderBy(sql`RANDOM()`)
    .limit(1)
    .get();

  if (!randomDoc) {
    throw new Error('No documents found in Oracle knowledge base');
  }

  const content = ctx.sqlite.prepare(FTS_CONTENT_BY_ID).get(randomDoc.id) as { content: string } | undefined;

  if (!content) {
    throw new Error('Document content not found in FTS index');
  }

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({
        principle: {
          id: randomDoc.id,
          type: randomDoc.type,
          content: content.content,
          source_file: randomDoc.sourceFile,
          concepts: parseConcepts(randomDoc.concepts)
        }
      }, null, 2)
    }]
  };
}
