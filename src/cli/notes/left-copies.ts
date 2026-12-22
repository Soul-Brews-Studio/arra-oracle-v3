/**
 * Copies of the database that an earlier `notes` run, or a `data export` of an older build (`data-vacuum-`), left in the temp
 * directory because it was stopped (#3456). Named, never deleted.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Log } from './counts.ts';

export const DRY_COPY = 'arra-notes-dry-';

/** This user's folders only. Call it before the run makes its own. */
export function printLeftCopies(log: Log, tmp = os.tmpdir()): void {
  let left: string[] = [];
  try {
    left = fs.readdirSync(tmp).filter((name) => /^(arra-notes-(dry|backup)|data-vacuum)-/.test(name)).map((name) => path.join(tmp, name)).filter((dir) => {
      const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
      return stat?.isDirectory() && stat.uid === process.getuid?.();
    });
  } catch { return; } // a temp directory that cannot be listed says nothing
  if (left.length === 0) return;
  log(`${left.length} folder(s) of another notes run or data export are in the temp directory and may hold a copy of the notes. Delete them if none is going on:`);
  for (const dir of left) log(`  ${dir}`);
}
