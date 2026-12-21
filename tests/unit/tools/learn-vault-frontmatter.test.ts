import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Database from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import fs from 'fs';
import os from 'os';
import path from 'path';

import * as schema from '@/db/schema.ts';
import { REPO_ROOT } from '@/config.ts';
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

const ORIGINAL_ENQUEUE = process.env.ORACLE_INDEXER_ENQUEUE;

let sqlite: Database;
let tmpRoot: string;
let filePath: string | null;

beforeEach(() => {
  process.env.ORACLE_INDEXER_ENQUEUE = '1';
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-learn-frontmatter-'));
  sqlite = new Database(':memory:');
  sqlite.exec(SCHEMA);
  filePath = null;
});

afterEach(() => {
  try { sqlite.close(); } catch {}
  if (filePath && fs.existsSync(filePath)) try { fs.unlinkSync(filePath); } catch {}
  if (fs.existsSync(tmpRoot)) try { fs.rmSync(tmpRoot, { recursive: true }); } catch {}
  if (ORIGINAL_ENQUEUE) process.env.ORACLE_INDEXER_ENQUEUE = ORIGINAL_ENQUEUE;
  else delete process.env.ORACLE_INDEXER_ENQUEUE;
});

describe('handleLearn vault interchange frontmatter', () => {
  test('writes source, tags, and project into the file, and indexes only the body', async () => {
    const ctx: ToolContext = {
      db: drizzle(sqlite, { schema }),
      sqlite,
      repoRoot: tmpRoot,
      vectorStore: null as unknown as ToolContext['vectorStore'],
      vectorStatus: 'unknown',
      version: 'test',
    };

    const res = await handleLearn(ctx, {
      pattern: `frontmatter branch ${Date.now()} ${Math.random()}`,
      source: 'M5 enqueue test',
      concepts: ['m5', 'vault-interchange'],
      project: 'github.com/Soul-Brews-Studio/arra-oracle-v3',
    });
    const parsed = JSON.parse(res.content[0].text);
    filePath = path.isAbsolute(parsed.file) ? parsed.file : path.join(REPO_ROOT, parsed.file);
    const row = sqlite.query('SELECT content FROM oracle_fts WHERE id = ?').get(parsed.id) as {
      content: string;
    };

    const written = fs.readFileSync(filePath, 'utf-8');

    expect(parsed.success).toBe(true);
    // The markdown file carries the frontmatter...
    expect(written).toContain('source: M5 enqueue test');
    expect(written).toContain('tags: [m5, vault-interchange]');
    expect(written).toContain('project: github.com/soul-brews-studio/arra-oracle-v3');
    // ...but the FTS row is the body only: frontmatter is metadata, not content (#3026).
    expect(row.content.startsWith('---')).toBe(false);
    expect(row.content).not.toContain('tags: [m5');
    expect(row.content).toContain('frontmatter branch');
  }, 15_000);
});
