// A temp database with one note in the `acme` tenant and one in the default tenant, for the #3328 supersede tests.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-supersede-tenant-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
export const { runSupersede } = await import('@/tools/supersede.ts');

export function seed(id: string, tenantId: string) {
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId, type: 'learning', sourceFile: `ψ/memory/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
  }).run();
}

export function supersededBy(id: string): string | null | undefined {
  return (dbMod.sqlite.prepare('SELECT superseded_by FROM oracle_documents WHERE id = ?').get(id) as { superseded_by: string | null } | null)
    ?.superseded_by;
}
