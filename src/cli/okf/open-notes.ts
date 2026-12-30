/** The notes of a source folder that may go into a bundle, which is made to be handed out: nothing of another space. */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { DB_PATH } from '@/config.ts';
import { headOf } from '@/indexer/note-head.ts';
import { closedToReader, whoseFile } from '@/indexer/whose-file.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { tenantPathOwner } from '@/tools/read-owner.ts';
import { fromPsi, withoutPrivateFiles } from '@/vault/private-copies.ts';
import { assertPrivateListSet, assertPrivateSpacesKnown } from '@/vault/private-setting.ts';

/** `relPath` is relative to `sourceDir`, which may be a ψ, a folder in one, a link to one, or a folder that holds some. */
export function openNotes<T extends { relPath: string; content: string }>(sourceDir: string, docs: T[]): T[] {
  const base = [sourceDir, fs.realpathSync(sourceDir)].map((dir) => fromPsi(dir.split(path.sep).join('/'))).find(Boolean);
  const psi = nearestPsi(sourceDir);
  if (psi) assertPrivateSpacesKnown(psi);
  if (fs.existsSync(databaseFile())) { const sqlite = openDatabase(); try { assertPrivateListSet(sqlite); } finally { sqlite.close(); } }
  const asked = docs.map((doc) => ({ relativePath: base ? `${base}/${doc.relPath}` : doc.relPath, content: doc.content, doc }))
    .filter((file) => !tenantPathOwner(file.relativePath));
  // Without a list of private spaces, or a database, the file's own word is all there is.
  if (privateSpaces().size === 0) return asked.filter((file) => !closedToReader(whoseFile(file.relativePath, headOf(file.content)), undefined)).map((file) => file.doc);
  const sqlite = openDatabase();
  const roots = base === 'ψ' ? [path.dirname(sourceDir), path.dirname(fs.realpathSync(sourceDir))] : [];
  try { return withoutPrivateFiles(sqlite, asked, { roots }).map((file) => file.doc); } finally { sqlite.close(); }
}

/** The ψ this folder lies in, or the one it holds. */
function nearestPsi(sourceDir: string): string | null {
  for (const dir of [sourceDir, fs.realpathSync(sourceDir)].map((dir) => path.resolve(dir))) {
    const parts = dir.split(path.sep), at = parts.lastIndexOf('ψ');
    if (at >= 0) return parts.slice(0, at + 1).join(path.sep);
    if (fs.existsSync(path.join(dir, 'ψ'))) return path.join(dir, 'ψ');
  }
  return null;
}

const databaseFile = () => process.env.ORACLE_DB_PATH?.trim() || DB_PATH;

/** Only the database says which notes of the shared folders are a private space's. */
function openDatabase(): Database {
  try {
    const sqlite = new Database(databaseFile(), { readonly: true });
    sqlite.query('SELECT 1 FROM oracle_documents LIMIT 1').get();
    return sqlite;
  } catch (error) {
    throw new Error(`This server has private spaces, and the database that says which notes are theirs cannot be read: nothing was exported (${(error as Error).message})`);
  }
}
