/** What tests of `remember`, `forget` and `again` do with a made-up arra from outside: look into its index, damage it, hold it open, read what it printed. */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { hear } from '@/own/hear.ts';
import type { OwnArra, Said } from '@tests/_support/own-arra-kit.ts';

export const dataDir = (own: OwnArra): string => path.join(own.root, '.arra');
export const indexFile = (own: OwnArra): string => path.join(dataDir(own), 'oracle.db');

/** Rows of the index as it lies there, or of another one. Read only, and let go at once. */
export function look<T = Record<string, unknown>>(own: OwnArra, sql: string, file = indexFile(own)): T[] {
  const db = new Database(file, { readonly: true });
  try { return db.query(sql).all() as T[]; } finally { db.close(); Bun.gc(true); }
}
export function change(own: OwnArra, sql: string, file = indexFile(own)): void {
  const db = new Database(file);
  try { db.exec(sql); } finally { db.close(); Bun.gc(true); }
}
/** The files whose notes the index has, by their own names: `key.md`. */
export const notesIn = (own: OwnArra, file?: string): string[] =>
  look<{ f: string }>(own, 'SELECT DISTINCT source_file AS f FROM oracle_documents', file).map((row) => path.basename(row.f)).sort();

/** The first page: SQLite does not know the file as a database any more. */
export function damage(own: OwnArra): void {
  const to = fs.openSync(indexFile(own), 'r+');
  try { fs.writeSync(to, Buffer.alloc(4096, 'x'), 0, 4096, 0); } finally { fs.closeSync(to); }
}

/** Another program has the index open, as `arra mcp` has it for an agent. `alone`: it lets nobody else in meanwhile. */
export async function whileOpen<T>(own: OwnArra, work: () => Promise<T>, { alone = false } = {}): Promise<T> {
  const db = new Database(indexFile(own));
  db.exec('PRAGMA journal_mode = WAL');
  db.query('SELECT count(*) FROM oracle_documents').get();
  if (alone) { db.exec('PRAGMA locking_mode = EXCLUSIVE'); db.exec('BEGIN EXCLUSIVE'); }
  try { return await work(); } finally { if (alone) db.exec('COMMIT'); db.close(); Bun.gc(true); }
}

/** The line to type that was printed last: those lines stand by themselves, three spaces in. */
export const toType = (out: string): string => out.split('\n').filter((line) => /^ {3}(?:arra|mv) /.test(line)).at(-1)!.trim();

/** Does src/own/hear.ts take this line for that? A test of what comes after it waits until it does. */
export function heardAs(line: string, what: string): boolean {
  try { return hear(line, { cwd: '/nowhere', home: '/nowhere' }).do === what; } catch { return false; }
}

/** `arra again --back`, typed. As long as that is not heard, the command is called as cli/src/commands/own.ts will call it. */
export function goBack(own: OwnArra, env: Record<string, string> = {}): Promise<Said> {
  if (heardAs('again --back', 'again')) return own.type('arra again --back', { env });
  const say = path.resolve(import.meta.dir, '../../src/own/again-say.ts');
  const call = `process.exit(await (await import('${say}')).againCommand('${dataDir(own)}', '${own.root}', { back: true }))`;
  return own.type(`'${process.execPath}' -e "${call}"`, { env: { ...env, ORACLE_DATA_DIR: dataDir(own), ORACLE_REPO_ROOT: own.root } });
}
