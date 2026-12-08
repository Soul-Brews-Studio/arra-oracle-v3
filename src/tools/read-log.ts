import type { ToolContext } from './types.ts';
/**
 * A read is the "used" half of retrieval observability: search_log says what came back, a `read` row in
 * document_access says what was then opened (docs/memory-observability/SPEC.md). Never fails the read.
 */
export async function noteRead(ctx: ToolContext, id: string | undefined, sourceFile: string | undefined, project: string | null | undefined): Promise<void> {
  try {
    const docId = id || (sourceFile
      ? (ctx.sqlite.prepare('SELECT id FROM oracle_documents WHERE source_file = ? LIMIT 1').get(sourceFile) as { id: string } | null)?.id
      : undefined);
    if (!docId) return;
    const { logDocumentAccess } = await import('../server/logging.ts');
    logDocumentAccess(docId, 'read', project ?? undefined);
  } catch { /* observability must never break a read */ }
}

