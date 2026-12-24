/**
 * Which files a read-by-path may serve. Shared by GET /api/file, GET /api/read and oracle_read (and so
 * host.documents.read): every site that turns a caller-supplied path into file content asks `readablePlace` here and
 * reads the place it gets back with `readJudged`. The file that is read is the file that was judged, by its type:
 * `readJudged` takes nothing else (tests/build/reads-the-judged-place.test.ts).
 *
 * The repo root is the data dir in the usual layout (<dataDir>/ψ exists), so "inside the repo root" alone would
 * also cover the data dir's own state files. Fail closed:
 *   1. a real path inside the data dir is readable only inside <dataDir>/ψ (also the real ψ, which may be a symlink
 *      to a vault: a link out of ψ to a data-dir file resolves back into the data dir and is refused);
 *   2. state/secret file names are never readable, wherever they sit (util/state-file.ts);
 *   3. state directories (~/.config, ~/.ssh, ...) are never readable;
 *   4. a path with a `.git` segment (requested or real) is never readable, and a requested path with a `..` segment is not
 *      judged at all (it would name one place and be tested as another);
 *   5. the place is a plain file and lies in one of the folders the reader names (`roots`): the folders are asked of the place, never of the path as text;
 *   6. the path must be notes: a ψ segment in the requested or the real path, or the source_file of a document the indexer or the owner
 *      wrote (indexed-source.ts). Whose file it is, is asked separately (src/tools/read-owner.ts, file-owner.ts).
 *      Every legitimate caller (Studio DocDetail, the read CLI plugin, maw) passes a document's source_file.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { isStateName, realPlace } from '@/util/state-file.ts';

const PSI = '\u03c8';

const STATE_DIRS = ['.config', '.ssh', '.aws', '.gnupg'];

function within(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function real(p: string): string | null {
  try { return realPlace(p); } catch { return null; }
}

function dataDirs(): string[] {
  const dirs = [process.env.ORACLE_DATA_DIR?.trim(), ORACLE_DATA_DIR].filter((d): d is string => !!d);
  return [...new Set(dirs.map((d) => real(d) ?? path.resolve(d)))];
}

export interface ReadableOptions {
  /**
   * The folders this read may serve from: the place has to lie in one of them, or in the ψ of one (a ψ may be a link to a vault). An empty one, one that is not on disk and the
   * whole disk are none. 'any ψ': a note its owner names by its full path, in whichever repo: the place has to lie in a ψ.
   */
  roots: ReadonlyArray<string | null | undefined> | 'any ψ';
  /** The path as the caller named it (a source_file), for the ψ-segment rule. */
  requested?: string;
  /** True when the indexer or the owner made this path a document (countsAsIndexed). */
  indexed?: (requested: string) => boolean;
}

declare const judged: unique symbol;
/** A place the read rule said yes to. Only `readablePlace` makes one. */
export type JudgedPlace = string & { readonly [judged]: true };

/** Where `resolved` really is, when a read by path may serve it; else null. A link is judged by where it lands, and that place is what `readJudged` opens. */
export function readablePlace(resolved: string, opts: ReadableOptions): JudgedPlace | null {
  return allowed(resolved, opts) as JudgedPlace | null;
}

/** Yes or no, for a caller that reads nothing. A caller that reads asks for the place. */
export const isReadablePath = (resolved: string, opts: ReadableOptions): boolean => allowed(resolved, opts) !== null;

/** A file's text. Its last part is opened as it is: a link there is not followed (the kernel refuses). */
function textAt(file: string): string {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  try { return fs.readFileSync(fd, 'utf-8'); } finally { fs.closeSync(fd); }
}

/** The text at a judged place, and at no other: a link put there since the look is not followed. */
export const readJudged = (place: JudgedPlace): string => textAt(place);

/**
 * The text of a page that a listing of one of the server's own folders found (the inbox), or null. Only a plain file with one name is a page of its folder: a
 * link is not opened, so nothing it leads to is read, and neither is a second name of another file.
 */
export function readOwnPage(file: string): string | null {
  try { const at = fs.lstatSync(file); return at.isFile() && at.nlink === 1 ? textAt(file) : null; } catch { return null; }
}

/** No part of the way from `root` down to `dir` is a link, so what a listing of `dir` finds are that folder's own pages. (`root` itself may be one: a ψ that is a vault.) */
export function ownFolder(root: string, dir: string): boolean {
  const rel = path.relative(root, dir), parts = rel.split(path.sep).filter(Boolean);
  if (parts[0] === '..' || path.isAbsolute(rel)) return false;
  try { return parts.every((_, i) => !fs.lstatSync(path.join(root, ...parts.slice(0, i + 1))).isSymbolicLink()); } catch { return false; }
}

const segments = (p: string) => p.split(/[\\/]+/);

/** Does the place lie where this read may serve from? Both are real paths, so a link that leads out of a folder is out of it. */
function inside(roots: ReadableOptions['roots'], target: string): boolean {
  if (roots === 'any ψ') return segments(target).includes(PSI);
  return roots.some((root) => !!root && [root, path.join(root, PSI)].some((dir) => {
    const at = real(dir);
    return !!at && at !== path.parse(at).root && within(at, target);
  }));
}

function allowed(resolved: string, opts: ReadableOptions): string | null {
  const target = real(resolved);
  if (!target || !inside(opts.roots, target)) return null;
  let at: fs.Stats;
  try { at = fs.lstatSync(target); } catch { return null; }
  if (!at.isFile()) return null; // a folder, a pipe, a device
  const requested = opts.requested ?? '';
  const asked = segments(requested);
  if (asked.includes('..') || asked.includes('.git') || segments(target).includes('.git') || segments(resolved).includes('.git')) return null;
  if (isStateName(target) || isStateName(resolved)) return null;
  const homeDir = process.env.HOME?.trim() || os.homedir(); // os.homedir() caches $HOME on first call
  const home = real(homeDir) ?? homeDir;
  if (STATE_DIRS.some((d) => within(path.join(home, d), target))) return null;

  for (const dir of dataDirs()) {
    if (!within(dir, target)) continue;
    const psi = real(path.join(dir, PSI));
    if (!psi || !within(psi, target)) return null;
    // a hard link to a state file has a note's name and a real path inside psi: a note has one name
    if (at.nlink > 1) return null;
  }

  if (segments(path.normalize(requested)).includes(PSI) || segments(target).includes(PSI)) return target;
  return !!requested && !!opts.indexed?.(requested) ? target : null;
}
