/** A throwaway database and data dir for the SDK tests: never the live one. Call `openSdkTestDb()` in beforeAll, `close()` in afterAll. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function openSdkTestDb() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-sdk-'));
  const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, repo: process.env.ORACLE_REPO_ROOT };
  const repoRoot = path.join(root, 'repo');
  fs.mkdirSync(repoRoot, { recursive: true });
  process.env.ORACLE_DATA_DIR = path.join(root, 'data');
  process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
  process.env.ORACLE_REPO_ROOT = repoRoot;
  fs.mkdirSync(process.env.ORACLE_DATA_DIR, { recursive: true });
  const dbMod = await import('@/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  const now = Date.now();
  for (const [id, text] of [['doc-widget', 'Widget handbook\nThe widget is blue.'], ['doc-other', 'Other note\nNothing to see.']]) {
    dbMod.db.insert(dbMod.oracleDocuments).values({
      id, type: 'learning', sourceFile: `ψ/memory/${id}.md`, concepts: JSON.stringify(['sdk']), createdAt: now, updatedAt: now, indexedAt: now,
    }).run();
    dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, text, 'sdk');
  }
  const restore = (name: string, value: string | undefined) => { if (value === undefined) delete process.env[name]; else process.env[name] = value; };
  return {
    root, repoRoot, dbMod,
    close() {
      try { dbMod.closeDb(); } catch { /* already closed */ }
      restore('ORACLE_DATA_DIR', saved.dir); restore('ORACLE_DB_PATH', saved.db); restore('ORACLE_REPO_ROOT', saved.repo);
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

export const FIXTURES = path.join(import.meta.dir, 'fixtures');
