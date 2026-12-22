// Writes and removes notes the way a run without the token does: no request, no mark (#3436).
import { runWithTenant } from '@/middleware/tenant.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { storeDocuments } from '@/indexer/storage.ts';
import { dbMod } from '@tests/_support/private-live-kit.ts';
import { ftsContent } from '@/search/fts-write.ts';

export function insertDoc(id: string, tenantId: string, text: string): void {
  dbMod.db.insert(dbMod.oracleDocuments).values({ id, tenantId, type: 'learning', sourceFile: `ψ/memory/${id}.md`, concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1, createdBy: 'made-up' }).run();
  dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, ftsContent(dbMod.sqlite, id, text), '');
}
export const reindex = (space: string, notes: Record<string, string>) => runWithTenant(space, () => storeDocuments(dbMod.sqlite, dbMod.db, null, null, Object.entries(notes).map(([id, content]) => (
  { id, type: 'learning' as const, source_file: `ψ/memory/${id}.md`, content, concepts: [], created_at: 1, updated_at: 1 }))));
export const remove = (space: string, ids: string[]) => runWithTenant(space, () => removeDocuments(dbMod, ids));
