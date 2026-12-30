/**
 * Since when the private spaces of this server have had folders of their own. A hand-off, or a finding of a trace, in a shared folder names no
 * space: from before that time it may be a private space's, so it is closed to everybody until a person has looked; a later one is open
 * (src/cli/notes/ownerless.ts).
 *
 * The time is in the database (settings). It is beside the notes too, in ψ/tenants/.private-since, one line and no name, so that a database
 * built again from the files has it. It is the one word among the notes that can open something, therefore:
 *   - it is written here only, when the database has a time and there is no such file: never over one that is there, and no word of a caller
 *     gets into it (tests/unit/knowledge/a-private-token-takes-no-file.test.ts tries every door);
 *   - a database takes its time from it only while it has none of its own and holds nothing older: into a database that was there before, the
 *     file came from somewhere else;
 *   - where both have a time the later one counts, because it closes more;
 *   - a file that cannot be read, that has no time in it or one that lies ahead counts as none;
 *   - one that was lost and is written again gets the time of its line as its own, for the files beside it still have theirs. Not where every note is
 *     newer than the line: that folder is a copy or a clone;
 *   - the vault does not carry it (src/vault/discovery.ts): it speaks of one folder, and of the server that wrote into it.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../config.ts';

export const PRIVATE_SINCE = '.private-since';
const KEY = 'private_handoffs_before', FILE = `ψ/tenants/${PRIVATE_SINCE}`, MOMENT = 10_000;

export interface Since { at: number; /** Do the files still have the times they were written at? A copy or a clone gives them new ones, this file too. */ dated: boolean }

/** The file's own word; why it counts as none; null when there is none. */
function inFile(root: string): Since | { wrong: string } | null {
  const file = path.join(root, FILE);
  let text: string, mtime: number;
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 64) return { wrong: 'it is not the one line the server writes' };
    [text, mtime] = [fs.readFileSync(file, 'utf-8'), stat.mtimeMs];
  } catch (error) { return /^(?:ENOENT|ENOTDIR)$/.test((error as { code?: string }).code ?? '') ? null : { wrong: 'it cannot be read' }; }
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\n?$/.test(text) ? Date.parse(text.trim()) : NaN;
  if (!Number.isFinite(at)) return { wrong: 'there is no time in it' };
  return at > Date.now() ? { wrong: 'its time lies ahead' } : { at, dated: Math.abs(mtime - at) < MOMENT };
}

function inDatabase(sqlite: Database): number | null {
  const row = sqlite.query('SELECT value FROM settings WHERE key = ?').get(KEY) as { value: string } | null;
  return row && /^\d+$/.test(row.value) ? Number(row.value) : null;
}

/** Was the database made after that time? Nothing was written into it before. */
const madeSince = (sqlite: Database, at: number): boolean =>
  sqlite.query('SELECT 1 FROM oracle_documents WHERE indexed_at < ?1 UNION ALL SELECT 1 FROM trace_log WHERE updated_at < ?1 LIMIT 1').get(at) === null;

/** Null: no time that counts, so everything that names no space is from before. */
export function privateSince(sqlite: Database, root = REPO_ROOT): Since | null {
  const own = inDatabase(sqlite), read = inFile(root), file = read && 'at' in read ? read : null;
  if (own === null) return file && madeSince(sqlite, file.at) ? file : null;
  return file && file.at >= own ? file : { at: own, dated: false };
}

/** Is a note here older than that time? Then the files have the times they were written at: in a copied folder all of them are new. */
const hasOlder = (root: string, at: number): boolean => ['ψ/memory/learnings', 'ψ/inbox/handoff'].map((dir) => path.join(root, dir))
  .some((dir) => { try { return fs.readdirSync(dir).some((name) => name.endsWith('.md') && fs.lstatSync(path.join(dir, name)).mtimeMs < at); } catch { return false; } });

/** For a server with a private space that has just begun to listen, and for whoever made the list of closed notes: the time goes into the database once, and from there into the file where there is none. */
export function keepPrivateSince(sqlite: Database, root = REPO_ROOT): void {
  const now = Date.now();
  sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO NOTHING').run(KEY, String(privateSince(sqlite, root)?.at ?? now), now);
  const own = inDatabase(sqlite), file = path.join(root, FILE);
  if (own === null || inFile(root) !== null || !fs.existsSync(path.join(root, 'ψ'))) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${new Date(own).toISOString()}\n`, { flag: 'wx' });
    if (hasOlder(root, own)) fs.utimesSync(file, new Date(own), new Date(own));
  } catch { /* a folder nobody may write to, or another process was first: the database has the time */ }
}

/** For the owner, at the end of a run: the file counts as none, or it and the database do not say the same. */
export function sinceLines(sqlite: Database, root = REPO_ROOT): string[] {
  const own = inDatabase(sqlite), read = inFile(root), iso = (at: number) => new Date(at).toISOString();
  if (own === null || read === null) return [];
  if ('wrong' in read) return [`${FILE} counts as none: ${read.wrong}. The time in the database counts, ${iso(own)}. Take the file away, and the server writes it anew`];
  return read.at === own ? [] : [`${FILE} says ${iso(read.at)} and the database ${iso(own)}: the later one counts`];
}
