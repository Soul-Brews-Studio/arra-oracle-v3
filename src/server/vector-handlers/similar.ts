import { and, eq, inArray } from 'drizzle-orm';
import { db, oracleDocuments, sqlite } from '@/db/index.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { EMBEDDING_MODELS, ensureVectorStoreConnected } from '@/vector/factory.ts';
import { cosineDistanceToSimilarity } from '@/vector/scoring.ts';
import type { VectorStoreAdapter } from '@/vector/types.ts';
import type { SearchResult } from '../types.ts';
import { errorForLog } from '@/util/log-text.ts';
import { closedAmong, openRow } from '@/indexer/closed-notes.ts';

async function getVectorStore(model?: string): Promise<VectorStoreAdapter> {
  return ensureVectorStoreConnected(model);
}

export function tenantDocExists(id: string, tenantId: string): boolean {
  return Boolean(db.select({ id: oracleDocuments.id })
    .from(oracleDocuments)
    .where(and(eq(oracleDocuments.id, id), eq(oracleDocuments.tenantId, tenantId), openRow(db)))
    .get());
}

export async function handleSimilar(
  docId: string,
  limit = 5,
  model?: string,
): Promise<{ results: SearchResult[]; docId: string }> {
  try {
    const tenantId = readTenantId();
    if (tenantId && !tenantDocExists(docId, tenantId)) return { results: [], docId };
    const client = await getVectorStore(model && EMBEDDING_MODELS[model] ? model : undefined);
    const chromaResults = await client.queryById(docId, limit);
    if (!chromaResults.ids || chromaResults.ids.length === 0) return { results: [], docId };

    const idFilter = inArray(oracleDocuments.id, chromaResults.ids);
    const rows = db.select({
      id: oracleDocuments.id,
      type: oracleDocuments.type,
      sourceFile: oracleDocuments.sourceFile,
      concepts: oracleDocuments.concepts,
      project: oracleDocuments.project,
    })
      .from(oracleDocuments)
      .where(and(idFilter, tenantId ? eq(oracleDocuments.tenantId, tenantId) : undefined, openRow(db)))
      .all();
    const docMap = new Map(rows.map((row) => [row.id, row]));

    const closed = closedAmong(sqlite, chromaResults.ids);
    const results: SearchResult[] = chromaResults.ids.flatMap((id: string, i: number) => {
      const doc = docMap.get(id);
      if ((tenantId && !doc) || closed.has(id)) return [];
      const distance = chromaResults.distances?.[i] || 1;
      return [{
        id,
        type: doc?.type || chromaResults.metadatas?.[i]?.type || 'unknown',
        content: chromaResults.documents?.[i] || '',
        source_file: doc?.sourceFile || chromaResults.metadatas?.[i]?.source_file || '',
        concepts: doc?.concepts ? JSON.parse(doc.concepts) : [],
        project: doc?.project,
        source: 'vector' as const,
        score: cosineDistanceToSimilarity(distance),
      }];
    });
    return { results, docId };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[Similar Search Error]', errorForLog(error));
    throw new Error(`Similar search failed: ${msg}`);
  }
}
