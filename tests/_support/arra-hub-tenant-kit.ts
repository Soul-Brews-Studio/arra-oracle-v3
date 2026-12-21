// #3313 fixture: a temp database with the same hub note held by the default tenant and by cedar, so the arra
// read and search paths can be asked, with no tenant context, which tenant's rows they return.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-hub-tenant-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
process.env.ORACLE_EMBEDDER = 'none';

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
export const TERM = 'kilnhubterm';
const now = Date.UTC(2026, 11, 21);
for (const [id, tenantId] of [['hub:acme:self-note', 'default'], ['hub:acme:cedar-note', 'cedar']]) {
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId, type: 'learning', sourceFile: `${id}.md`, origin: 'hub:acme', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'test',
  }).run();
  dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `# ${id}\n${TERM} note`, '');
}
