/**
 * What a start-over has in `.arra` while it works: its turn, and a workspace. The system itself holds the turn for this process: however that ends, by a
 * power cut too, the turn is free again. The number of a process, written into a file, would say less: after a restart another program has it.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { Refused } from './trouble.ts';

/** Gives back what ends the turn. As a writer, not EXCLUSIVE: two that ask for that at one moment can refuse each other, and then nobody has it. */
export function takeTurn(dataDir: string): () => void {
  const turn = new Database(path.join(dataDir, 'own-again.lock'));
  try { turn.exec('BEGIN IMMEDIATE'); } catch (error) {
    turn.close();
    throw /locked|busy/i.test(String(error)) ? new Refused('Another start-over is at work just now.') : error;
  }
  return () => turn.close();
}

const WORK = 'new-';
export const workspace = (dataDir: string): string => path.join(dataDir, `${WORK}${process.pid}`);
/** What start-overs left that were killed. Whoever asks has the turn and no workspace yet: so nobody works on them. */
export const leftovers = (dataDir: string): string[] =>
  fs.readdirSync(dataDir).filter((name) => name.startsWith(WORK)).map((name) => path.join(dataDir, name));
