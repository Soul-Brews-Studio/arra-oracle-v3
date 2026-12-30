// #3383: oracle_learn inside a private space neither embeds inline nor enqueues; a default learn still embeds, with its tenant in the metadata.
import { afterAll, beforeAll, expect, mock, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import * as realFactory from '@/vector/factory.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-learn-priv-'));
const saved = { data: process.env.ORACLE_DATA_DIR, repo: process.env.ORACLE_REPO_ROOT, priv: process.env.ORACLE_PRIVATE_SPACES, enq: process.env.ORACLE_INDEXER_ENQUEUE };
process.env.ORACLE_REPO_ROOT = root;
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
fs.mkdirSync(process.env.ORACLE_DATA_DIR, { recursive: true });
process.env.ORACLE_PRIVATE_SPACES = 'relic';
const embedded: Array<{ id: string; metadata: Record<string, unknown> }> = [];
mock.module('@/vector/factory.ts', () => ({
  ...realFactory,
  getEmbeddingModels: () => ({ m: { collection: 'c', model: 'm' } }),
  ensureVectorStoreConnected: async () => ({ addDocuments: async (d: typeof embedded) => { embedded.push(...d); } }),
}));
const { handleLearn } = await import('@/tools/learn.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { createDatabase } = await import('@/db/index.ts');

let sqlite: Database;
let ctx: any;
beforeAll(() => {
  const dbPath = path.join(root, 'o.db');
  sqlite = createDatabase(dbPath).sqlite;
  ctx = { db: drizzle(sqlite, { schema }), sqlite, repoRoot: root, vectorStore: null, vectorStatus: 'unknown', version: 'test' };
});
afterAll(() => {
  sqlite.close();
  fs.rmSync(root, { recursive: true, force: true });
  for (const [k, v] of [['ORACLE_DATA_DIR', saved.data], ['ORACLE_REPO_ROOT', saved.repo], ['ORACLE_PRIVATE_SPACES', saved.priv], ['ORACLE_INDEXER_ENQUEUE', saved.enq]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});
const learn = async (tenant: string | undefined, text: string) => JSON.parse((await runWithTenant(tenant, () => handleLearn(ctx, { pattern: text }))).content[0].text);
const jobs = () => (sqlite.query('SELECT COUNT(*) AS n FROM indexing_jobs').get() as { n: number }).n;

test('relic learn, inline path: FTS row, no embed call', async () => {
  delete process.env.ORACLE_INDEXER_ENQUEUE;
  const out = await learn('relic', `wombat private idea ${Date.now()}`);
  expect(out.success).toBe(true);
  expect(sqlite.query("SELECT COUNT(*) AS n FROM oracle_fts WHERE content LIKE '%wombat%'").get()).toEqual({ n: 1 });
  expect(embedded).toEqual([]);
});

test('relic learn, enqueue path: no job', async () => {
  process.env.ORACLE_INDEXER_ENQUEUE = '1';
  await learn('relic', `second private idea ${Date.now()}`);
  expect(jobs()).toBe(0);
});

test('default learn: embeds with tenant_id in the metadata, and enqueues', async () => {
  delete process.env.ORACLE_INDEXER_ENQUEUE;
  await learn(undefined, `public idea ${Date.now()}`);
  expect(embedded.length).toBe(1);
  expect(embedded[0].metadata.tenant_id).toBe('default');
  process.env.ORACLE_INDEXER_ENQUEUE = '1';
  await learn(undefined, `another public idea ${Date.now()}`);
  expect(jobs()).toBeGreaterThan(0);
});
