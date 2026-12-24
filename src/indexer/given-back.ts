/**
 * Files a person gave back to the default space (`notes give-back`, src/cli/notes/give-back.ts): nothing proves whose they are, so they
 * were closed (first-indexed.ts, `unproved`), and the owner looked. One row in the settings table, KEY. Only that command writes it:
 * setSetting refuses the key, and nothing here is given out but a number.
 *
 * An entry is a word about one file, not a right: whether the file may still be open is asked again at every read (closed-notes.ts).
 * An entry nobody can read is none, and the file stays closed.
 */
import type { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const GIVEN_BACK_KEY = 'private_given_back';
export interface Mark { at: number; by: string }
export interface GivenBack extends Mark { /** The real place of the file, spelled as on the disk. */ path: string; /** Taken back again. The entry stays. */ undone?: Mark;
  /** Private tools had rows on the file, and it was given back in spite of these (toolsMark): one more, and it is closed again. */ tools?: string }

const isMark = (value: unknown): value is Mark => !!value && typeof value === 'object' && Number.isFinite((value as Mark).at) && typeof (value as Mark).by === 'string';
const isEntry = (value: unknown): value is GivenBack => isMark(value) && typeof (value as GivenBack).path === 'string' && path.isAbsolute((value as GivenBack).path)
  && (!('tools' in value) || typeof (value as GivenBack).tools === 'string') && (!('undone' in value) || isMark((value as GivenBack).undone));

/** Every entry, the undone ones too. `broken`: how many cannot be read; -1 when the row as a whole cannot. */
export function readGivenBack(sqlite: Database): { entries: GivenBack[]; broken: number } {
  let value: string | null | undefined;
  try { value = (sqlite.query('SELECT value FROM settings WHERE key = ?').get(GIVEN_BACK_KEY) as { value: string | null } | null)?.value; } catch (error) {
    if (/no such table/i.test(String(error))) return { entries: [], broken: 0 };
    throw error;
  }
  if (value === undefined) return { entries: [], broken: 0 };
  try {
    const list = JSON.parse(value ?? '') as unknown;
    if (!Array.isArray(list)) return { entries: [], broken: -1 };
    const entries = list.filter(isEntry);
    return { entries, broken: list.length - entries.length };
  } catch { return { entries: [], broken: -1 }; }
}

/** The rows of private tools a file was given back in spite of, without their ids: those can hold words of a note. */
export const toolsMark = (ids: string[]): string => createHash('sha256').update(JSON.stringify([...ids].sort())).digest('hex');
/** Is the file at this place given back, in spite of just these rows? */
export const isGiven = (sqlite: Database, place: string, tools: string[] = []): boolean =>
  readGivenBack(sqlite).entries.some((entry) => !entry.undone && entry.path === place && (!tools.length || entry.tools === toolsMark(tools)));

/** The real places that are given back now. */
export const givenPaths = (sqlite: Database): Set<string> => new Set(readGivenBack(sqlite).entries.filter((entry) => !entry.undone).map((entry) => entry.path));

/** The real place of a regular file named from this root, when no link below the root's ψ or the root led there and the name is spelled as on the disk. */
export function plainPlace(root: string, file: string): string | null {
  try {
    const at = path.resolve(root, file), rel = path.relative(path.resolve(root), at);
    if (!rel || rel.startsWith('..') || !fs.lstatSync(at).isFile()) return null;
    const [first, ...rest] = rel.split(path.sep);
    // The server's own ψ may be a link: that is where its notes are. Nothing below it may be one.
    const base = first === 'ψ' ? path.join(fs.realpathSync.native(path.join(root, first)), ...rest) : path.join(fs.realpathSync.native(root), rel);
    const real = fs.realpathSync.native(at);
    return real === base ? real : null;
  } catch { return null; }
}

/** The file as it is now, without reading it: another size, time or file is another text to judge. The change time shows also an edit that put the old time back. */
export function stampOf(place: string | null): string | null {
  try { const stat = place === null ? null : fs.statSync(place); return stat && [stat.size, stat.mtimeMs, stat.ctimeMs, stat.ino].join(':'); } catch { return null; }
}

/** Is the file still at the real place an entry names? */
export const regularPlace = (place: string): boolean => { try { return fs.lstatSync(place).isFile() && fs.realpathSync.native(place) === place; } catch { return false; } };

/** Changes when a private space's notes or any trace do: then the list of what is closed has to be made again. */
export function privateState(sqlite: Database, spaces: Iterable<string>): string {
  const ids = [...spaces], traces = sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'trace_log'").get();
  const notes = sqlite.query(`SELECT count(*) AS n, max(rowid) AS last, max(updated_at) AS at, total(length(source_file)) AS names FROM oracle_documents WHERE lower(tenant_id) IN (${ids.map(() => '?').join(',')})`).get(...ids);
  return JSON.stringify([notes, traces ? sqlite.query("SELECT count(*) AS n, max(updated_at) AS at, total(length(found_learnings)) AS names FROM trace_log").get() : null]);
}
