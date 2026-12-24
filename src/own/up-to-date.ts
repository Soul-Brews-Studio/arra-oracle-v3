/** Reads what is new in the folders and gives it its vectors. A command does it before it answers; the process of an agent, which stays open for hours, when the agent speaks. */
import { acquireSyncLock } from '@/vault/sync-lock.ts';
import { readFolders, type ReadFolder } from './folders.ts';
import { writeVectors } from './meaning.ts';

/** One process at a time changes what is known, or two would read the same thousand files. Null: another one is at it, and was not done within `wait` ms. What is known so far can be asked meanwhile. */
export async function inTurn<T>(work: () => Promise<T>, wait: number): Promise<{ done: T } | null> {
  let turn: { release(): void } | undefined;
  for (const end = performance.now() + wait; !turn;) {
    try { turn = acquireSyncLock('own-reading.lock'); } catch (error) {
      if (!/already running|EEXIST/.test(String(error))) throw error;
      if (performance.now() >= end) return null;
      await Bun.sleep(50);
    }
  }
  try { return { done: await work() }; } finally { turn.release(); }
}

export async function readWhatIsNew(show?: (line: string) => void): Promise<ReadFolder[]> {
  const read = await readFolders();
  if (read.some((one) => one.fresh)) await writeVectors(show);
  return read;
}

const EVERY = 20_000;
/** For `arra mcp`: a look when it starts and whenever the agent says something, one at a time, not more often than each 20 s. It never holds an answer up. */
export function followAnAgent(input: NodeJS.ReadableStream = process.stdin): void {
  let last = -EVERY, busy = false;
  const look = () => {
    if (busy || performance.now() - last < EVERY) return;
    busy = true;
    inTurn(() => readWhatIsNew(), 0).catch((error) => console.error('[own arra] a look at the folders failed:', error instanceof Error ? error.message : error)).finally(() => { busy = false; last = performance.now(); });
  };
  look();
  input.on('data', look);
}
