// OracleIndexer.index() writes the indexing_status row for the space it runs in (#3388), not NULL (= the default space).
import { afterAll, expect, test } from 'bun:test';
import Database from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OracleIndexer } from '@/indexer/index.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-status-space-'));
const dataDir = path.join(tmp, 'data');
const repoRoot = path.join(tmp, 'repo');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(path.join(repoRoot, 'ψ', 'memory', 'learnings'), { recursive: true });
fs.writeFileSync(path.join(repoRoot, 'ψ', 'memory', 'learnings', 'a.md'), '# A\n\nsome searchable note');
const prev = { d: process.env.ORACLE_DATA_DIR, p: process.env.ORACLE_DB_PATH };
process.env.ORACLE_DATA_DIR = dataDir;
process.env.ORACLE_DB_PATH = path.join(dataDir, 'oracle.db');
afterAll(() => {
  if (prev.d === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = prev.d;
  if (prev.p === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = prev.p;
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('a named space run leaves its own name on the status row', async () => {
  const dbPath = process.env.ORACLE_DB_PATH!;
  const indexer = new OracleIndexer({
    repoRoot, dbPath, chromaPath: path.join(dataDir, 'chroma'),
    sourcePaths: { resonance: 'ψ/memory/resonance', learnings: 'ψ/memory/learnings', retrospectives: 'ψ/memory/retrospectives', distillations: 'ψ/memory/distillations', learn: 'ψ/learn' },
  });
  try { await runWithTenant('clinic', () => indexer.index({ append: true, backup: false })); } finally { await indexer.close(); }
  const db = new Database(dbPath, { readonly: true });
  try {
    expect((db.query('SELECT tenant_id AS t FROM indexing_status WHERE id = 1').get() as { t: string | null }).t).toBe('clinic');
  } finally { db.close(); }
});
