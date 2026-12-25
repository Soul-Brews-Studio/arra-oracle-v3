/**
 * Reads what is new in the folders and gives it its vectors. A command does it before it answers; the process of an agent, which stays open for hours,
 * when the agent speaks.
 */
import path from 'node:path';
import { Database } from 'bun:sqlite';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { readFolders, type ReadFolder } from './folders.ts';
import { mendVectors } from './mend-vectors.ts';
import { modelInUse, notLongerThan, setUpMeaning, vectorsOwed, writeVectors, type Written } from './meaning.ts';
import { isQuick, waitingNow } from './vectors.ts';

/** The system itself holds the turn for this process: however the process ends, the turn is free again. Null: another one has it. */
function takeTurn(): (() => void) | null {
  const turn = new Database(path.join(ORACLE_DATA_DIR, 'own-reading.lock'));
  try { turn.exec('BEGIN EXCLUSIVE'); return () => turn.close(); } catch (error) {
    turn.close();
    if (/locked|busy/i.test(String(error))) return null;
    throw error;
  }
}

/**
 * One process at a time changes what is known, or two would read the same thousand files. Null: another one is at it, and was not done within `wait` ms.
 * What is known so far can be asked meanwhile.
 */
export async function inTurn<T>(work: () => Promise<T>, wait: number): Promise<{ done: T } | null> {
  let giveBack: (() => void) | null;
  for (const end = performance.now() + wait; !(giveBack = takeTurn());) {
    if (performance.now() >= end) return null;
    await Bun.sleep(50);
  }
  try { return { done: await work() }; } finally { giveBack(); }
}

export interface News {
  folders: ReadFolder[];
  meaning: Written;
  model?: string;
  /** The model was found just now. */
  found: boolean;
  /** Notes whose vector was lost (mend-vectors.ts). */
  lost: number;
}
/**
 * `thorough`: everything is looked at, not only what the last look wrote down, and the embedder in use is asked whether it still has its model.
 * `within` ms: for somebody who waits for an answer. The vectors that take longer are written at the next looks, or when `arra` is typed.
 */
export interface HowToLook { thorough?: boolean; within?: number; show?: (line: string) => void }

export async function whatIsNew({ thorough = false, within, show }: HowToLook = {}): Promise<News> {
  const before = modelInUse(), model = before && !thorough ? before : await setUpMeaning(), lost = thorough ? await mendVectors() : 0;
  const folders = await readFolders(false, { thorough, show }), owed = vectorsOwed();
  const later = owed === 'slow' && within !== undefined && !await isQuick(), none: Written = { written: 0, failed: false, waiting: later ? waitingNow() : 0 };
  return { folders, meaning: owed && !later ? await writeVectors(show, { within }) : none, model, found: model !== before, lost };
}
export const readWhatIsNew = async (show?: (line: string) => void): Promise<ReadFolder[]> => (await whatIsNew({ show })).folders;

const EVERY = 20_000;
/**
 * For `arra mcp`: a look when it starts and whenever the agent says something, one at a time, not more often than each 20 s. It never holds an answer
 * up.
 */
export function followAnAgent(input: NodeJS.ReadableStream = process.stdin): void {
  let last = -EVERY, busy = false;
  const look = () => {
    if (busy || performance.now() - last < EVERY) return;
    busy = true;
    inTurn(() => readWhatIsNew(), 0)
      .catch((error) => console.error('[own arra] a look at the folders failed:', error instanceof Error ? error.message : error))
      .finally(() => { busy = false; last = performance.now(); });
  };
  notLongerThan();
  look();
  input.on('data', look);
}
