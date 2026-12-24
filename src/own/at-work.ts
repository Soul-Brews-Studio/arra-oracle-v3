/** What a start-over has in `.arra` while it works: a lock and a workspace. Both name its process, so at any later time they say whether it still runs. */
import fs from 'node:fs';
import path from 'node:path';
import { isProcessAlive } from '@/process-manager/processes.ts';

export const LOCK = 'again.lock';
const WORK = 'new-';
export const workspace = (dataDir: string): string => path.join(dataDir, `${WORK}${process.pid}`);

/** What start-overs left that were killed: nobody works on it any more. Ask before this process has a workspace of its own. */
export function leftovers(dataDir: string): string[] {
  const works = (pid: number) => pid !== process.pid && isProcessAlive(pid);
  return fs.readdirSync(dataDir).filter((name) => name.startsWith(WORK) && !works(Number(name.slice(WORK.length)))).map((name) => path.join(dataDir, name));
}
