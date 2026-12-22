/** Where a command may write a file that holds a private space's rows (#3436): a backup, a side file. */
import fs from 'node:fs';
import path from 'node:path';
import { privateVectorRoot } from '@/vector/private-vector-space.ts';
import { Refused } from './context.ts';

/** The real path of `target`. Its folder exists, is closed to other users and is not in the data dir, whatever the spelling. */
export function closedPlace(target: string, what: string): string {
  const whole = path.resolve(target), parent = path.dirname(whole);
  let stat: fs.Stats;
  try { stat = fs.statSync(parent); } catch { throw new Refused(`the folder to put ${what} in does not exist`); }
  if (!stat.isDirectory() || (stat.mode & 0o077) !== 0) throw new Refused(`the folder to put ${what} in must be closed to other users (chmod 700)`);
  // Below the data dir it would be exported, listed as a space, or lost with it.
  const data = fs.statSync(path.dirname(privateVectorRoot(process.env)), { throwIfNoEntry: false });
  const real = fs.realpathSync.native(parent);
  for (let folder = real; data; folder = path.dirname(folder)) {
    const at = fs.statSync(folder);
    if (at.dev === data.dev && at.ino === data.ino) throw new Refused(`${what} does not go inside the data dir`);
    if (folder === path.dirname(folder)) break;
  }
  return path.join(real, path.basename(whole));
}
