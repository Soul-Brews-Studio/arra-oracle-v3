import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ToolContext } from '@/tools/types.ts';

const saved = { d: process.env.ORACLE_DATA_DIR, p: process.env.ORACLE_DB_PATH, ps: process.env.ORACLE_PRIVATE_SPACES };
export let root = '';
export let dbMod: typeof import('@/db/index.ts');
export let ctx: ToolContext;

export async function setup(): Promise<void> {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-read-owner-'));
  const repoRoot = path.join(root, 'repo');
  fs.mkdirSync(path.join(repoRoot, 'ψ/memory'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data'));
  process.env.ORACLE_DATA_DIR = path.join(root, 'data');
  process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
  dbMod = await import('@/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  ctx = { db: dbMod.db, sqlite: dbMod.sqlite, repoRoot } as ToolContext;
}

export function teardown(): void {
  dbMod?.closeDb();
  for (const [k, v] of [['ORACLE_DATA_DIR', saved.d], ['ORACLE_DB_PATH', saved.p], ['ORACLE_PRIVATE_SPACES', saved.ps]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  fs.rmSync(root, { recursive: true, force: true });
}

/** Write a file under the repo and index it for a tenant (null = no row). */
export function plant(rel: string, text: string, tenant: string | null, id = `doc-${rel}-${tenant}`): void {
  fs.writeFileSync(path.join(ctx.repoRoot, rel), text);
  if (!tenant) return;
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id, type: 'learning', sourceFile: rel, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: tenant }).run();
}
