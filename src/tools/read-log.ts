import type { ToolContext } from './types.ts';
/**
 * A read is the "used" half of retrieval observability: search_log says what came back, a `read` row in
 * document_access says what was then opened (docs/memory-observability/SPEC.md). Never fails the read.
 */
export async function noteRead(ctx: ToolContext, id: string | undefined, sourceFile: string | undefined, project: string | null | undefined): Promise<void> {
  try {
    const { tenantIdForWrite } = await import('../middleware/tenant.ts');
    const docId = id || (sourceFile
      ? (ctx.sqlite.prepare('SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = ? LIMIT 1').get(sourceFile, tenantIdForWrite()) as { id: string } | null)?.id
      : undefined);
    if (!docId) return;
    // Insert only: logDocumentAccess also bumps usage_count, which feeds ranking; a read log must not change ranking.
    const { db, documentAccess } = await import('../db/index.ts');
    db.insert(documentAccess).values({ documentId: docId, accessType: 'read', createdAt: Date.now(), tenantId: tenantIdForWrite(), project: project || null }).run();
  } catch { /* observability must never break a read */ }
}

