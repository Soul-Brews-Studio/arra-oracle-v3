// Shared fixture for the data export/import tests (#3353). Everything lives under mkdtemp dirs; HOME, ORACLE_DATA_DIR and
// ORACLE_DB_PATH are pointed at them so nothing can reach the real ~/.arra-oracle-v2.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const tmp = (tag: string): string => fs.mkdtempSync(path.join(os.tmpdir(), `data-${tag}-`));

export function sandbox(tag: string): { root: string; src: string; out: string } {
  const root = tmp(tag);
  process.env.HOME = root;
  process.env.ORACLE_DATA_DIR = path.join(root, 'live');
  process.env.ORACLE_DB_PATH = path.join(root, 'live', 'oracle.db');
  return { root, src: path.join(root, 'src'), out: path.join(root, 'out') };
}

export function makeDb(file: string, rows = 3): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.run('PRAGMA journal_mode = WAL');
  db.run('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)');
  for (let i = 0; i < rows; i++) db.run('INSERT INTO notes (body) VALUES (?)', [`note ${i}`]);
  db.close();
}

/** A data dir with real databases, a secret, debris, an attic, a vault and a symlink. */
export function dataDir(src: string): void {
  makeDb(path.join(src, 'oracle.db'));
  makeDb(path.join(src, 'vectors.db'), 2);
  makeDb(path.join(src, 'tenants', 'acme', 'oracle.db'), 1);
  const put = (rel: string, body = 'x') => { const f = path.join(src, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  put('mcp-http-token', 'secret-token\n');
  put('tenants/acme.token', 'tenant-secret\n');
  put('plugin-index-cache.json', JSON.stringify({ from: src }));
  put('oracle.db-wal'); put('oracle.db-shm');
  put('oracle.db.backup-2026-12-20'); put('oracle.db.export-2026-12-20.csv');
  put('serve.sh', '#!/bin/sh'); put('serve.sh.bak-1'); put('oracle-http.pid', '1\n'); put('index.lock');
  put('attic/old.txt'); put('ψ/vault-note.md', '# v'); put('all-vaults/a.md', '# a');
  fs.symlinkSync(tmp('link-target'), path.join(src, 'linked-out'));
}

export const files = (dir: string): string[] => fs.readdirSync(dir, { recursive: true }).map(String).sort();

/** Build a fixture data dir and export it; returns the export dir and where an import may go. */
export async function exported(tag: string): Promise<{ root: string; src: string; out: string; to: string }> {
  const { runExport } = await import('@/cli/commands/data-export.ts');
  const sb = sandbox(tag);
  dataDir(sb.src);
  runExport({ outDir: sb.out, from: sb.src });
  return { ...sb, to: path.join(sb.root, 'new-data') };
}
