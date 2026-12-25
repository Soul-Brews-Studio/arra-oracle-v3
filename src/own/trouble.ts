/**
 * What went wrong, in words that help: what it means for the notes, and what to type. The parts below say SQLITE_NOTADB or EACCES; a person reads neither.
 * ARRA_VERBOSE=1 shows what they said. No trouble with the index touches a note: notes are files, and what is told is a file before the index is asked.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ownPlace } from './place-and-day.ts';
import { at, typed } from './say.ts';

/** An error whose words were written for the person: they are said as they are. */
export class Refused extends Error {}

/**
 * The codes of each kind, and its words where an error has no code. Damaged is only what SQLite itself calls so. An index that another program holds fails
 * too, and making it anew would help nobody.
 */
const KINDS = {
  damaged: [/^SQLITE_(?:CORRUPT|NOTADB)/, /database disk image is malformed|file is not a database/],
  busy: [/^SQLITE_(?:BUSY|LOCKED)/, /database (?:table )?is locked/],
  full: [/^(?:SQLITE_(?:FULL|IOERR_SHMSIZE)|ENOSPC|EDQUOT)$/, /disk is full|no space left/i], // SHMSIZE: the small file beside the index could not grow
  closed: [/^(?:SQLITE_(?:READONLY|CANTOPEN).*|EACCES|EPERM|EROFS)$/, /readonly database|unable to open database file|must be writable and resolvable/],
  private: [/^$/, /ORACLE_PRIVATE_SPACES/],
} as const;
export type Trouble = keyof typeof KINDS;

interface Fault { code?: unknown; message?: string; path?: string; cause?: unknown }
/** The error and what stands behind it: a query wraps the word of the database in one of its own. The last one saw it first. */
function behind(error: unknown): Fault[] {
  const all: Fault[] = [];
  for (let one = error as Fault | undefined; one && all.length < 5; one = one.cause as Fault | undefined) all.push(one);
  return all;
}
const codeOf = ({ code }: Fault): string => (typeof code === 'string' ? code : '');
/** What the error and its causes say, a line each. */
export const faultWords = (error: unknown): string => behind(error).map((one) => `${codeOf(one)} ${one.message ?? String(one)}`.trim()).join('\n');

const isFull = (place: string): boolean => {
  try { const { bavail, bsize } = fs.statfsSync(place); return bavail * bsize < 1024 * 1024; } catch { return false; }
};
export function troubleOf(error: unknown): Trouble | null {
  const all = behind(error), kinds = Object.entries(KINDS) as Array<[Trouble, readonly [code: RegExp, words: RegExp]]>;
  const kind = kinds.find(([, [code]]) => all.some((one) => codeOf(one) && code.test(codeOf(one))))?.[0]
    ?? kinds.find(([, [, words]]) => all.some((one) => words.test(one.message ?? String(one))))?.[0] ?? null;
  return kind === 'closed' && isFull(ownPlace()) ? 'full' : kind; // of a full disk the database may only say that it cannot open its file
}
export const noRoom = (error: unknown): boolean => troubleOf(error) === 'full';

/** So says src/config/validate.ts of a folder it could not write in. */
const NOT_WRITABLE = /must be writable and resolvable; received "(.*?)"/;
/** A place that may not be read or written in, or the nearest folder above it that is there: what is in the way, and what opens it. */
function closed(error: unknown): string[] {
  const all = behind(error), said = NOT_WRITABLE.exec(faultWords(error))?.[1], named = all.find((one) => one.path);
  let there = said ?? named?.path ?? path.join(ownPlace(), '.arra');
  while (!fs.existsSync(there) && path.dirname(there) !== there) there = path.dirname(there);
  if (named && codeOf(named) === 'EPERM' && process.platform === 'darwin') { // not the rights of the file: macOS asked, and the person said no
    return [`macOS does not let me into ${at(there)}.`,
      'To let me: System Settings, Privacy & Security, Files and Folders, and there the terminal you type in.'];
  }
  const { R_OK, W_OK, X_OK } = fs.constants, stat = fs.statSync(there), own = ownPlace(), inArra = `${there}/`.startsWith(`${own}/`);
  const refused = (mode: number) => { try { fs.accessSync(there, mode); return ''; } catch (wrong) { return codeOf(wrong as Fault); } };
  const unread = refused(stat.isDirectory() ? R_OK | X_OK : R_OK), what = `I may not ${unread ? 'read' : 'write in'} ${at(inArra ? own : there)}.`;
  if (refused(W_OK) === 'EROFS') return [what, 'Its disk can only be read.'];
  // In my own folder every file may be closed as well, and all of it is another user's when somebody typed `sudo arra` once.
  if (stat.uid !== process.getuid?.()) return [what, inArra ? `To let me: sudo chown -R $(id -u) ${typed(own)}` : 'It belongs to somebody else.'];
  return [what, `To let me: chmod ${inArra ? `-R u+rwX ${typed(own)}` : `u+${unread ? 'rx' : 'rwx'} ${typed(there)}`}`];
}

const NAMES = 'ORACLE_PRIVATE_SPACES="their,names" arra ...';
/** The first line says what is wrong, a second one what to type. `later`: what comes when the trouble is over. */
export function wentWrong(error: unknown, later?: string): string[] {
  if (process.env.ARRA_VERBOSE === '1' && error instanceof Error) console.error(error.stack);
  if (error instanceof Refused) return [error.message];
  const text = faultWords(error);
  switch (troubleOf(error)) {
    case 'damaged': return ['My index is damaged. Your notes are files and are not touched. To make it anew: arra again'];
    case 'busy': return [`Another program has my index for itself just now. ${later ?? 'Type the same once more in a moment.'}`];
    case 'full': return [`The disk is full. Your notes are not touched. Make room. ${later ?? 'Then type the same once more.'}`];
    case 'closed': return closed(error);
    case 'private': return /is not the same list/.test(text)
      ? ['This shell names other private spaces than the last one that opened me. Nothing was opened.', `Name the same ones: ${NAMES}`]
      : ['Some of my notes belong to a private space, and this shell does not say which spaces are private. Nothing was opened.', `To open them: ${NAMES}`];
    default:
  }
  if (error instanceof Error && error.name === 'ConfigValidationError') {
    return ['A setting in this shell is wrong, so I did not begin:', ...text.split('\n').filter((line) => line.startsWith(' - ')).map((line) => line.trim())];
  }
  const index = behind(error).find((one) => codeOf(one).startsWith('SQLITE_')); // nothing is known to be damaged, and a new index may still be the way out
  if (index) return [`My index did not answer: ${index.message}.`, 'If that stays so, type: arra again'];
  if (error instanceof Error && error.name === 'Error' && !behind(error).some(codeOf)) return [behind(error).at(-1)!.message!.trim().split('\n')[0]!];
  if (behind(error).some((one) => codeOf(one) === 'ENOENT')) return ['A file went away while I read it. Type the same once more.'];
  return [text.split('\n').at(-1)!.trim() || 'That did not work.', 'To see more: ARRA_VERBOSE=1 arra ...'];
}

/** In one line, inside another sentence. */
export const trouble = (error: unknown, later?: string): string => wentWrong(error, later).join(' ');
/** For a page: what to type stands on a line of its own. */
export const troubleLines = (error: unknown, later?: string): string => wentWrong(error, later).join('\n   ');
