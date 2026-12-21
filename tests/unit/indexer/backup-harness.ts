/** Shared setup for the backup rotation tests: a temp directory, a tiny database, files with ledger entries. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Database } from 'bun:sqlite';
import type { IndexerConfig } from '@/types.ts';
import { recordBackup, readLedger, type BackupKind } from '@/indexer/backup-ledger.ts';

export function makeDir(): { dir: string; dbPath: string; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-backup-rotation-'));
  return { dir, dbPath: path.join(dir, 'oracle.db'), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** A real database file with just the tables the backup export reads. */
export function makeDb(dbPath: string): { sqlite: Database; config: IndexerConfig } {
  const sqlite = new Database(dbPath);
  sqlite.exec(`
    CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, type TEXT, source_file TEXT, concepts TEXT, project TEXT, tenant_id TEXT);
    CREATE TABLE oracle_fts_content (id INTEGER PRIMARY KEY, c0 TEXT, c1 TEXT, c2 TEXT);
    CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY, content TEXT);
    INSERT INTO oracle_documents VALUES ('d1', 'learning', 'a.md', '[]', 'p', NULL);
    INSERT INTO oracle_fts_content VALUES (1, 'd1', 'hello', '[]');
  `);
  return { sqlite, config: { dbPath } as IndexerConfig };
}

/** Create a file in the database directory. Not in the ledger unless seedLedgered is used. */
export function seed(dir: string, name: string, content = 'x'): string {
  const full = path.join(dir, name);
  fs.writeFileSync(full, content);
  return full;
}

/** Create a file and record it in the ledger as created at `at`. */
export function seedLedgered(dbPath: string, name: string, kind: BackupKind, at: number): string {
  const full = seed(path.dirname(dbPath), name);
  recordBackup(dbPath, full, kind, at);
  return full;
}

export const names = (dir: string): string[] => fs.readdirSync(dir).sort();
export const ledgerFiles = (dbPath: string): string[] => readLedger(dbPath).map((e) => e.file);
