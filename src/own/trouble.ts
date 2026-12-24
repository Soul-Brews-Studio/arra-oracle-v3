/**
 * What is wrong, in one line that says what to type. No trouble with the index touches a note: notes are files, and what is told is a file before the index
 * is asked.
 *
 * Damaged is only what SQLite itself calls so. An index that another program holds fails too, and making it anew would help nobody.
 */
import fs from 'node:fs';
import { ownPlace } from './place-and-day.ts';
import { at, typed } from './say.ts';

const KINDS = {
  damaged: [/^SQLITE_(?:CORRUPT|NOTADB)/, /database disk image is malformed|file is not a database/],
  busy: [/^SQLITE_(?:BUSY|LOCKED)/, /database (?:table )?is locked/],
  full: [/^(?:SQLITE_(?:FULL|IOERR_SHMSIZE)|ENOSPC|EDQUOT)$/, /database or disk is full/], // SHMSIZE: the small file beside the index could not grow
  closed: [/^(?:SQLITE_(?:READONLY|CANTOPEN).*|EACCES|EPERM|EROFS)$/, /readonly database|unable to open database file|must be writable and resolvable/],
  private: [/^$/, /ORACLE_PRIVATE_SPACES/],
} as const;
export type Trouble = keyof typeof KINDS;

/** An error whose words were written for the person: they are said as they are. */
export class Refused extends Error {}

/** An error and what stands behind it: the database's own words come as the cause of another error. */
function* behind(error: unknown): Generator<Error & { code?: unknown }> {
  for (let one = error; one instanceof Error; one = one.cause) yield one;
}
/** What happened, in the words of whoever saw it first. */
const line = (error: unknown) => ([...behind(error)].at(-1)?.message ?? String(error)).trim().split('\n')[0]!;

export function troubleOf(error: unknown): Trouble | null {
  const all = [...behind(error)], kinds = Object.entries(KINDS) as Array<[Trouble, readonly [code: RegExp, words: RegExp]]>;
  return kinds.find(([, [code]]) => all.some((one) => typeof one.code === 'string' && code.test(one.code)))?.[0]
    ?? kinds.find(([, [, words]]) => all.some((one) => words.test(one.message)))?.[0] ?? null;
}

/** What lets me write in my own folder again. It is another user's when somebody typed `sudo arra` once. */
function letMe(): string {
  const mine = fs.statSync(ownPlace(), { throwIfNoEntry: false })?.uid === process.getuid?.();
  return `I may not write in ${at(ownPlace())}. To let me: ${mine ? 'chmod -R u+rwX' : 'sudo chown -R $(id -u)'} ${typed(ownPlace())}`;
}

/** Why something could not be written as a file, and what to do about it. */
export function whyNotWritten(error: unknown): string {
  switch (troubleOf(error)) {
    case 'full': return 'The disk is full. Make room, and tell me again.';
    case 'closed': return letMe();
    default: return `${line(error)}.`;
  }
}

/** `later`: what to do about a trouble that passes by itself. `other`: about one that has no line of its own here; starting over is a way out of nearly all. */
export function trouble(error: unknown, later = 'Type it again in a moment.', other = '. If that stays so, type: arra again'): string {
  if (error instanceof Refused) return error.message;
  switch (troubleOf(error)) {
    case 'damaged': return 'My index is damaged. Your notes are files and are not touched. To make it anew: arra again';
    case 'busy': return `Another program has my index for itself just now. ${later}`;
    case 'full': return 'The disk is full, and my index needs room. Your notes are not touched. Make room, then type: arra';
    case 'closed': return letMe();
    case 'private': return 'I hold notes of a private space, and this shell does not say which spaces are private: I open nothing. '
      + 'Type it with their names: ORACLE_PRIVATE_SPACES="their,names" arra ...';
    default: return `My index did not answer: ${line(error)}${other}`;
  }
}
