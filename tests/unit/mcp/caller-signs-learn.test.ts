// A note written over /mcp with a member token says who wrote it (Nat 2026-12-22, NSM demo: "who is who"). Before this,
// every note from the five NSM oracles on M6 said created_by = oracle_learn. src/mcp/caller.ts + src/tools/learn.ts.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import Database from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as schema from '@/db/schema.ts';
import { REPO_ROOT } from '@/config.ts';
import { callerOf, withCaller } from '@/mcp/caller.ts';
import { handleLearn } from '@/tools/learn.ts';
import type { ToolContext } from '@/tools/types.ts';

const SCHEMA = `
CREATE TABLE oracle_documents (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  source_file TEXT NOT NULL,
  concepts TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  indexed_at INTEGER NOT NULL,
  valid_time INTEGER,
  superseded_by TEXT,
  superseded_at INTEGER,
  superseded_reason TEXT,
  origin TEXT,
  project TEXT,
  tenant_id TEXT NOT NULL DEFAULT 'default',
  created_by TEXT,
  usage_count INTEGER NOT NULL DEFAULT 0,
  last_accessed_at INTEGER, tier TEXT NOT NULL DEFAULT 'learning', previous_tier TEXT, archived_at INTEGER, said_by TEXT, posted_by TEXT, machine TEXT, said_at INTEGER, room TEXT, source_kind TEXT, index_hash TEXT
);
CREATE TABLE node_field (tenant_id TEXT NOT NULL DEFAULT 'default', node_id TEXT NOT NULL, field TEXT NOT NULL, delta INTEGER NOT NULL DEFAULT 0, value_text TEXT, value_num REAL, PRIMARY KEY (node_id, field, delta));
CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts, tokenize='porter unicode61');
CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL);
CREATE TABLE indexing_jobs (
  id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  model_key TEXT NOT NULL,
  collection TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')*1000),
  claimed_at INTEGER,
  finished_at INTEGER,
  error TEXT
);
`;

const DAKANDA = { authInfo: { clientId: 'member:invite:ดากานดา-911f', extra: { tenant: 'nsm', scope: 'write', name: 'ดากานดา' } } };
let sqlite: Database;
let tmpRoot: string;
const files: string[] = [];
const saved = process.env.ORACLE_INDEXER_ENQUEUE;

beforeEach(() => {
  process.env.ORACLE_INDEXER_ENQUEUE = '1';
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-caller-'));
  sqlite = new Database(':memory:');
  sqlite.exec(SCHEMA);
});
afterEach(() => {
  try { sqlite.close(); } catch {}
  for (const f of files.splice(0)) if (fs.existsSync(f)) try { fs.unlinkSync(f); } catch {}
  if (fs.existsSync(tmpRoot)) try { fs.rmSync(tmpRoot, { recursive: true }); } catch {}
  if (saved === undefined) delete process.env.ORACLE_INDEXER_ENQUEUE; else process.env.ORACLE_INDEXER_ENQUEUE = saved;
});

const ctx = (): ToolContext => ({ db: drizzle(sqlite, { schema }), sqlite, repoRoot: tmpRoot, vectorStore: null as unknown as ToolContext['vectorStore'], vectorStatus: 'unknown', version: 'test' });

async function learn(pattern: string) {
  const res = await handleLearn(ctx(), { pattern, source: 'caller test', concepts: ['caller'] });
  const parsed = JSON.parse(res.content[0].text);
  files.push(path.isAbsolute(parsed.file) ? parsed.file : path.join(REPO_ROOT, parsed.file));
  return (sqlite.query('SELECT created_by FROM oracle_documents WHERE id = ?').get(parsed.id) as { created_by: string }).created_by;
}

test('the signature is the member name and login; the master token has none', () => {
  expect(callerOf(DAKANDA)).toBe('ดากานดา · member:invite:ดากานดา-911f');
  expect(callerOf({ authInfo: { clientId: 'arra-oracle-mcp-http' } })).toBeUndefined();
});

test('oracle_learn called by a member is signed by that member; without one it stays oracle_learn', async () => {
  expect(await withCaller(DAKANDA, () => learn(`signed note ${Date.now()} ${Math.random()}`))).toBe('ดากานดา · member:invite:ดากานดา-911f');
  expect(await learn(`plain note ${Date.now()} ${Math.random()}`)).toBe('oracle_learn');
}, 15_000);
