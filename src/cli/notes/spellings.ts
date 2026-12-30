/** Names that are one file on some disks and two on others: `Elm.md` and `elm.md`, and both spellings of an accent. */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const folded = (name: string) => name.normalize('NFC').toLowerCase();
export const sameFile = (a: string, b: string) => { try { const one = fs.statSync(a), two = fs.statSync(b); return one.dev === two.dev && one.ino === two.ino; } catch { return false; } };

/** A Mac opens `elm.md` for `Elm.md`, and for both spellings of an accent: is the file there under exactly this name? */
export const isItsName = (file: string, from: string) => path.basename(fs.realpathSync.native(file)) === path.posix.basename(from);

/** Other spellings of a name that rows have, for one that `folded` makes equal. */
export function spellingsIn(sqlite: Database): (from: string) => string[] {
  const all = new Map<string, string[]>();
  for (const { f } of sqlite.query("SELECT DISTINCT source_file AS f FROM oracle_documents WHERE instr(source_file, 'ψ/') > 0").iterate() as Iterable<{ f: string }>) {
    const known = all.get(folded(f)); if (known) known.push(f); else all.set(folded(f), [f]);
  }
  return (from) => (all.get(folded(from)) ?? []).filter((name) => name !== from);
}
