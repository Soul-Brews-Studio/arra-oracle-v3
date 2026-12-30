/**
 * Shared set-up for the retro-id tests: a temp data directory with its own database, vaults written under
 * <tmp>/vaults, and an in-process indexer run. Nothing here touches the live data directory.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const BODY = (what: string) => `## What happened\nThe ${what} vault wrote this section, long enough to be kept by the retro parser.\n`;

export interface Sandbox {
  tmp: string;
  vaults: string;
  dbPath: string;
  write(root: string, rel: string, body: string): string;
  index(root: string, opts?: { append?: boolean }): Promise<void>;
  rows(): Array<{ id: string; source_file: string; project: string | null }>;
  texts(): Record<string, string>;
  cleanup(): void;
}

const KEYS = ['ORACLE_DATA_DIR', 'ORACLE_DB_PATH', 'ORACLE_REPO_ROOT', 'ORACLE_TENANT_ID', 'ORACLE_INDEX_SECURITY_CORPUS'] as const;

export async function sandbox(): Promise<Sandbox> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-retro-ids-'));
  const dbPath = path.join(tmp, 'data', 'oracle.db');
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  process.env.ORACLE_DATA_DIR = path.join(tmp, 'data');
  process.env.ORACLE_DB_PATH = dbPath;
  delete process.env.ORACLE_REPO_ROOT;
  delete process.env.ORACLE_TENANT_ID;
  delete process.env.ORACLE_INDEX_SECURITY_CORPUS;
  const { createDatabase, resetDefaultDatabaseForTests } = await import('@/db/index.ts');
  resetDefaultDatabaseForTests(dbPath);
  const { OracleIndexer } = await import('@/indexer/index.ts');
  const { createIndexerConfig } = await import('@/indexer/runner.ts');
  const query = <T>(sql: string): T[] => {
    const { sqlite } = createDatabase(dbPath);
    try { return sqlite.prepare(sql).all() as T[]; } finally { sqlite.close(); }
  };
  return {
    tmp,
    vaults: path.join(tmp, 'vaults'),
    dbPath,
    write(root, rel, body) {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, body);
      return file;
    },
    async index(root, opts = {}) {
      const indexer = new OracleIndexer(createIndexerConfig(root));
      try { await indexer.index({ append: opts.append === true }); } finally { await indexer.close(); }
    },
    rows: () => query('SELECT id, source_file, project FROM oracle_documents ORDER BY id'),
    texts: () => Object.fromEntries(query<{ id: string; content: string }>('SELECT id, content FROM oracle_fts').map((r) => [r.id, r.content])),
    cleanup() {
      resetDefaultDatabaseForTests(':memory:');
      for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
}

export const RETRO = 'ψ/memory/retrospectives/2026-12/21/10.00_session.md';
export const vaultRetro = (org: string, repo: string) => `github.com/${org}/${repo}/${RETRO}`;
