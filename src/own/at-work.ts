/**
 * What a start-over has in `.arra` while it works: a lock that names its process, and a workspace named by it. So at any later time both say whether it still
 * runs. Light on purpose: whoever is about to open the index can ask first.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isProcessAlive } from '@/process-manager/processes.ts';

export const LOCK = 'again.lock';
const WORK = 'new-';
export const workspace = (dataDir: string): string => path.join(dataDir, `${WORK}${process.pid}`);

/** Is the index being made anew just now? Then nobody else can open it, and that is no damage. */
export function againAtWork(dataDir: string): boolean {
  try { return isProcessAlive((JSON.parse(fs.readFileSync(path.join(dataDir, LOCK), 'utf8')) as { pid: number }).pid); } catch { return false; }
}

/** What a start-over left that was killed: a copy, and nobody works on it any more. Call it before this process makes a workspace of its own. */
export function clearUp(dataDir: string): void {
  for (const name of fs.readdirSync(dataDir)) {
    const pid = name.startsWith(WORK) ? Number(name.slice(WORK.length)) : null;
    if (pid !== null && (pid === process.pid || !isProcessAlive(pid))) fs.rmSync(path.join(dataDir, name), { recursive: true });
  }
}
