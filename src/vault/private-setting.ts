/**
 * Does this process know which spaces are private? The list is in the server's environment only, and a command started in a
 * shell without it would take every private note for a shared one. Two traces of a missing setting, each a refusal.
 */
import type { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { byIndexRun } from '../indexer/index-copy.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';

/** A private space's folder holds a `.gitignore` of `*` (keepOutOfGit): one is there, and its space is not in the list. */
export function assertPrivateSpacesKnown(psiDir: string): void {
  const tenants = path.join(psiDir, 'tenants');
  let spaces: string[];
  try { spaces = fs.readdirSync(tenants); } catch { return; } // no space has a folder
  const marked = (space: string) => { try { return fs.readFileSync(path.join(tenants, space, '.gitignore'), 'utf-8').trim() === '*'; } catch { return false; } };
  const unknown = spaces.filter((space) => !isPrivateSpace(space) && marked(space)).length;
  if (unknown) throw new Error(`${unknown} folder(s) in ψ/tenants belong to a private space, but ORACLE_PRIVATE_SPACES does not name it here: nothing was read or copied. Set it as the server has it (or, for a space that is no longer private, remove the .gitignore in its folder and the line \`arra_private: true\` in the heads of its files).`);
}

const SEEN = 'private_spaces_seen';
/** The list as the server has it, without its names. */
const mark = () => { const spaces = [...privateSpaces()].sort(); return `${spaces.length}:${createHash('sha256').update(spaces.join(',')).digest('hex').slice(0, 16)}`; };

/** The server writes down at its start which list it has, so that a command in another shell can tell a missing or a different one. */
export function rememberPrivateSpaces(sqlite: Database): void {
  if ((sqlite.query('SELECT value FROM settings WHERE key = ?').get(SEEN) as { value: string } | null)?.value === mark()) return; // no lock for nothing
  sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3 WHERE value IS NOT ?2').run(SEEN, mark(), Date.now());
}

const hasTable = (sqlite: Database, name: string) => sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== null;

/** Did another space than the person's own write a note or a trace here? What an index run brought does not count. */
export function hasOtherSpaces(sqlite: Database): boolean {
  const rows = sqlite.query("SELECT DISTINCT created_by FROM oracle_documents WHERE lower(COALESCE(tenant_id, 'default')) <> 'default'").all() as Array<{ created_by: string | null }>;
  return !rows.every((row) => byIndexRun(row.created_by))
    || (hasTable(sqlite, 'trace_log') && sqlite.query("SELECT 1 FROM trace_log WHERE lower(COALESCE(tenant_id, 'default')) <> 'default' LIMIT 1").get() !== null);
}

/**
 * For a command. The server's own word counts first. Without it (no server of this build has run): the list is not set at all,
 * and the database has notes or traces other spaces wrote. A list that is set, also to nothing, is then an answer.
 */
export function assertPrivateListSet(sqlite: Database): void {
  const seen = hasTable(sqlite, 'settings') ? (sqlite.query('SELECT value FROM settings WHERE key = ?').get(SEEN) as { value: string } | null)?.value : undefined;
  if (seen !== undefined) {
    if (seen.startsWith('0:') || seen === mark()) return;
    throw new Error(`The server of this database has private spaces, and ORACLE_PRIVATE_SPACES ${process.env.ORACLE_PRIVATE_SPACES === undefined ? 'is not set here' : 'is not the same list here'}: nothing was read or copied. Set it as the server has it (after a change of the list, start the server once).`);
  }
  if (process.env.ORACLE_PRIVATE_SPACES !== undefined || !hasOtherSpaces(sqlite)) return;
  throw new Error("This database has notes of other spaces, and ORACLE_PRIVATE_SPACES is not set here: nothing was read or copied. Set it as the server has it, or to '' when no space is private.");
}
