/** What every `private-store` command works with (#3436): the space, the database, and a way to run inside the space with its token. */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { runAsOpenedPrivateSpace } from '@/middleware/private-token-mark.ts';
import { privateVectorSpace } from '@/vector/private-vector-space.ts';
import type { Args } from './args.ts';

/** A refusal in words of our own: safe to print and to record. */
export class Refused extends Error {}

export type Log = (line: string) => void;

/** No note is made, moved or removed while `work` runs: it holds the database's write lock, for reading and writing as one step. */
export async function holdingNotes<T>(sqlite: Database, work: () => Promise<T>): Promise<T> {
  sqlite.exec('BEGIN IMMEDIATE');
  try { return await work(); } finally { sqlite.exec('COMMIT'); }
}
export interface Context {
  args: Args;
  space: string;
  token: string;
  sqlite: Database;
  log: Log;
  /** Runs `work` in the space, marked as opened with its token: the only way its store opens. */
  within<T>(work: () => T): T;
  /** Counts for the audit line, set by the command. */
  counts: Record<string, number>;
}

export function readToken(args: Args, env = process.env): string {
  if (!args.tokenFile) {
    const token = env.ORACLE_TENANT_TOKEN?.trim();
    if (!token) throw new Refused('give the space\'s token in ORACLE_TENANT_TOKEN or in --token-file');
    return token;
  }
  let stat: fs.Stats;
  try { stat = fs.statSync(args.tokenFile); } catch { throw new Refused('the token file cannot be read'); }
  if (!stat.isFile() || (stat.mode & 0o077) !== 0) throw new Refused('the token file must be a file closed to other users (chmod 600)');
  const token = fs.readFileSync(args.tokenFile, 'utf8').trim();
  if (!token) throw new Refused('the token file is empty');
  return token;
}

/** Throws unless the token is the space's own. Asked before the database or a store is opened. */
export function checkToken(space: string, token: string): void {
  try { runAsOpenedPrivateSpace(space, token, () => {}); } catch (error) {
    // Fixed sentences of the token check; they name the space at most.
    throw new Refused((error as Error).message);
  }
}

/** For the commands that open the space's own store. */
export function needSwitchedOn(space: string): void {
  const rule = privateVectorSpace(space);
  if (!rule.on) throw new Refused(rule.reason);
}

export const makeWithin = (space: string, token: string): Context['within'] => (work) => runAsOpenedPrivateSpace(space, token, work);
