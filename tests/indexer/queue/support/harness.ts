/**
 * Fixtures for the queue-correctness tests. Everything lives in a temp directory: ORACLE_DATA_DIR and
 * ORACLE_DB_PATH point into it, so neither the live data directory nor a real vector-server.json is read.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IndexerConfig, OracleDocument } from '@/types.ts';
import { OracleIndexer } from '@/indexer/index.ts';
import { createDatabase } from '@/db/index.ts';
import { configPath, generateDefaultConfig, writeVectorConfig } from '@/vector/config.ts';

const saved = { dataDir: process.env.ORACLE_DATA_DIR, dbPath: process.env.ORACLE_DB_PATH };
const temps: string[] = [];

export interface Harness { tmp: string; dataDir: string; repoRoot: string; dbPath: string }

export function makeHarness(name: string): Harness {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `arra-queue-${name}-`));
  temps.push(tmp);
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  process.env.ORACLE_DATA_DIR = dataDir;
  process.env.ORACLE_DB_PATH = path.join(dataDir, 'oracle.db');
  return { tmp, dataDir, repoRoot: path.join(tmp, 'repo'), dbPath: process.env.ORACLE_DB_PATH };
}

export function restoreHarness(): void {
  if (saved.dataDir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.dataDir;
  if (saved.dbPath === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = saved.dbPath;
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
}

/** vector-server.json with these collections (`enabled` per key); every one embeds with the same local model name. */
export function writeCollections(h: Harness, enabled: Record<string, boolean>): void {
  const cfg = generateDefaultConfig();
  const base = cfg.collections['bge-m3'];
  cfg.collections = {};
  for (const [key, on] of Object.entries(enabled)) {
    cfg.collections[key] = { ...base, collection: `queue_test_${key}`, model: key, primary: false, enabled: on };
  }
  writeVectorConfig(cfg, configPath(h.dataDir));
}

export function writeLearning(h: Harness, filename: string, body: string): void {
  const dir = path.join(h.repoRoot, 'ψ', 'memory', 'learnings');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, filename), body, 'utf8');
}

export async function runIndex(h: Harness): Promise<void> {
  const config: IndexerConfig = {
    repoRoot: h.repoRoot,
    dbPath: h.dbPath,
    chromaPath: path.join(h.dataDir, 'chroma'),
    sourcePaths: {
      resonance: 'ψ/memory/resonance',
      learnings: 'ψ/memory/learnings',
      retrospectives: 'ψ/memory/retrospectives',
      distillations: 'ψ/memory/distillations',
      learn: 'ψ/learn',
    },
  };
  const indexer = new OracleIndexer(config);
  try { await indexer.index(); } finally { await indexer.close(); }
}

export function rows<T>(dbPath: string, sql: string): T[] {
  const db = new Database(dbPath, { readonly: true });
  try { return db.query(sql).all() as T[]; } finally { db.close(); }
}

export function exec(dbPath: string, sql: string): void {
  const db = new Database(dbPath);
  try { db.exec(sql); } finally { db.close(); }
}

/** An open database with the full schema, for tests that call the queue or the lookup directly. */
export function openDb(h: Harness) {
  return createDatabase(h.dbPath);
}

export function chunk(id: string, content: string, over: Partial<OracleDocument> = {}): OracleDocument {
  return { id, type: 'learning', source_file: `ψ/memory/learnings/${id}.md`, content, concepts: [], created_at: 1, updated_at: 1, ...over };
}
