/**
 * Which files a read-by-path may serve. Shared by GET /api/file, GET /api/read and oracle_read (and so
 * host.documents.read): every site that turns a caller-supplied path into file content asks here, after realpath.
 *
 * The repo root is the data dir in the usual layout (<dataDir>/ψ exists), so "inside the repo root" alone would
 * also cover the data dir's own state files. Fail closed:
 *   1. a real path inside the data dir is readable only inside <dataDir>/ψ (also the real ψ, which may be a symlink
 *      to a vault: a link out of ψ to a data-dir file resolves back into the data dir and is refused);
 *   2. state/secret file names are never readable, wherever they sit (STATE_NAMES);
 *   3. state directories (~/.config, ~/.ssh, ...) are never readable;
 *   4. the path must be notes: a ψ segment in the requested or the real path, or an indexed document's source_file.
 *      Every legitimate caller (Studio DocDetail, the read CLI plugin, maw) passes a document's source_file.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ORACLE_DATA_DIR } from '@/config.ts';

const PSI = '\u03c8';

const STATE_NAMES: RegExp[] = [
  /^mcp-http-token/i, /-token(\.(txt|json|key))?$/i, /\.db(-wal|-shm|-journal)?$/i, /\.sqlite3?(-wal|-shm)?$/i,
  /^serve\.sh/i, /^\.env/i, /\.pem$/i, /\.key$/i, /^id_[a-z0-9]+(\.pub)?$/i, /^oracle\.db\.export-.*\.json$/i,
  /^\.netrc$/i, /^credentials(\.(json|txt|ini))?$/i,
];
const STATE_DIRS = ['.config', '.ssh', '.aws', '.gnupg'];

function within(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function real(p: string): string | null {
  try { return fs.realpathSync(p); } catch { return null; }
}

function dataDirs(): string[] {
  const dirs = [process.env.ORACLE_DATA_DIR?.trim(), ORACLE_DATA_DIR].filter((d): d is string => !!d);
  return [...new Set(dirs.map((d) => real(d) ?? path.resolve(d)))];
}

export interface ReadableOptions {
  /** The path as the caller named it (a source_file), for the ψ-segment rule. */
  requested?: string;
  /** True when this path is an indexed document's source_file. */
  indexed?: (requested: string) => boolean;
}

/** `resolved` is the path to read; it is realpath'd here so a symlink is judged by where it lands. */
export function isReadablePath(resolved: string, opts: ReadableOptions = {}): boolean {
  const target = real(resolved);
  if (!target) return false;
  if (STATE_NAMES.some((re) => re.test(path.basename(target))) || STATE_NAMES.some((re) => re.test(path.basename(resolved)))) return false;
  const home = real(os.homedir()) ?? os.homedir();
  if (STATE_DIRS.some((d) => within(path.join(home, d), target))) return false;

  for (const dir of dataDirs()) {
    if (!within(dir, target)) continue;
    const psi = real(path.join(dir, PSI));
    if (!psi || !within(psi, target)) return false;
  }

  const requested = opts.requested ?? '';
  const segments = (p: string) => p.split(/[\\/]+/);
  if (segments(requested).includes(PSI) || segments(target).includes(PSI)) return true;
  return !!requested && !!opts.indexed?.(requested);
}
