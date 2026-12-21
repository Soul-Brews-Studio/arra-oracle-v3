// A temp database and a temp repo for the #3328 no-tenant reindex tests: a reindex with no tenant (bun run index, a
// no-header POST /api/indexer/reindex) must read and change only the default tenant's rows.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-reindex-tenant-'));
export const repoRoot = path.join(tmp, 'repo');
process.env.ORACLE_DATA_DIR = path.join(tmp, 'data');
process.env.ORACLE_DB_PATH = path.join(tmp, 'data', 'oracle.db');
delete process.env.ORACLE_REPO_ROOT;

export function writeNote(rel: string, body: string) {
  fs.mkdirSync(path.dirname(path.join(repoRoot, rel)), { recursive: true });
  fs.writeFileSync(path.join(repoRoot, rel), body);
}

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
export const { runOracleReindex } = await import('@/indexer/runner.ts');

/** An indexer row of the `acme` tenant, as an acme reindex would leave it. */
export function seedAcme(id: string, sourceFile: string, project: string | null) {
  const now = Date.now();
  dbMod.sqlite.prepare(`INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES ('acme', 'acme', 'active', ?, ?)`).run(now, now);
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId: 'acme', type: 'resonance', sourceFile, project, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'indexer',
  }).run();
}

export const row = (id: string) => dbMod.sqlite.prepare('SELECT id, superseded_by FROM oracle_documents WHERE id = ?').get(id) as
  { id: string; superseded_by: string | null } | null;
