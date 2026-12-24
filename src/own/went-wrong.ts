/**
 * What went wrong, in words that help: what it means for the notes, and what to type. The parts below say SQLITE_NOTADB or EACCES; a person reads neither.
 * ARRA_VERBOSE=1 shows what they said.
 */
import fs from 'node:fs';
import path from 'node:path';
import { at, typed } from './say.ts';

interface Fault { code?: string; message?: string; path?: string; cause?: unknown }
/** The error and what caused it: a query wraps the word of the database in one of its own. */
function causes(error: unknown): Fault[] {
  const all: Fault[] = [];
  for (let one = error as Fault | undefined; one && all.length < 5; one = one.cause as Fault | undefined) all.push(one);
  return all;
}

/** What the error and its causes say, a line each. */
export const faultWords = (error: unknown): string => causes(error).map((one) => `${one.code ?? ''} ${one.message ?? String(one)}`.trim()).join('\n');

const FULL = ['The disk is full, so I could not go on. Your notes are not touched. Make some room, then type the same once more.'];
const KNOWN: Array<[words: RegExp, say: string[]]> = [
  [/SQLITE_(?:CORRUPT|NOTADB)|malformed|not a database/i,
    ['My index is damaged. Your notes are files and are not touched. To make a new index from them: arra again']],
  [/ENOSPC|SQLITE_FULL|disk is full|no space left/i, FULL],
  [/SQLITE_(?:BUSY|LOCKED)|database is locked/i,
    ['Another program holds my index just now. Type the same once more in a moment.']],
  [/ORACLE_PRIVATE_SPACES is not the same list/,
    ['This shell names other private spaces than the last one that opened me. Nothing was opened.',
      '   Name the same ones: ORACLE_PRIVATE_SPACES="their,names" arra ...']],
  [/ORACLE_PRIVATE_SPACES/,
    ['Some of my notes belong to a private space, and this shell does not say which spaces are private. Nothing was opened.',
      '   To open them: ORACLE_PRIVATE_SPACES="their,names" arra ...']],
];
const CLOSED = /EACCES|EPERM|EROFS|SQLITE_(?:READONLY|CANTOPEN)|readonly database|unable to open database/i;
/** So says src/config/validate.ts of a folder it could not write in. */
const NOT_WRITABLE = /must be writable and resolvable; received "(.*?)"/;

/** A place that may not be read or written in, or the nearest folder above it that is there: what is in the way, and what opens it. */
function closed(place: string, code: string): string[] {
  let there = place;
  while (!fs.existsSync(there) && path.dirname(there) !== there) there = path.dirname(there);
  if (code === 'EPERM' && process.platform === 'darwin') { // not the rights of the file: macOS asks the person first, and the answer was no
    return [`macOS does not let me into ${at(there)}. Your notes are not touched.`,
      '   To allow it: System Settings, Privacy & Security, Files and Folders, and there the terminal you type in.'];
  }
  const { R_OK, W_OK, X_OK } = fs.constants, stat = fs.statSync(there);
  const refused = (mode: number) => { try { fs.accessSync(there, mode); return ''; } catch (error) { return (error as Fault).code; } };
  const unread = refused(stat.isDirectory() ? R_OK | X_OK : R_OK), { bavail, bsize } = fs.statfsSync(there);
  if (!unread && !refused(W_OK) && bavail * bsize < 1_000_000) return FULL; // of a full disk the database only says that it cannot open its file
  const said = `I may not ${unread ? 'read' : 'write in'} ${at(there)}, and I need to. Your notes are not touched.`;
  if (refused(W_OK) === 'EROFS') return [said, '   Its disk can only be read.'];
  if (stat.uid !== process.getuid?.()) return [said, '   It belongs to somebody else.'];
  const data = process.env.ORACLE_DATA_DIR ?? '', arra = path.dirname(data);
  const inArra = path.basename(data) === '.arra' && `${there}/`.startsWith(`${arra}/`); // there the files may be closed as well
  return [said, `   To allow it: chmod ${inArra ? `-R u+rwX ${typed(arra)}` : `u+${unread ? 'rx' : 'rwx'} ${typed(there)}`}`];
}

export function wentWrong(error: unknown): string[] {
  if (process.env.ARRA_VERBOSE === '1' && error instanceof Error) console.error(error.stack);
  const all = causes(error), text = faultWords(error);
  const known = KNOWN.find(([words]) => words.test(text));
  if (known) return known[1];
  const place = NOT_WRITABLE.exec(text)?.[1] ?? (CLOSED.test(text) ? all.find((one) => one.path)?.path ?? process.env.ORACLE_DATA_DIR : undefined);
  if (place) return closed(place, all.find((one) => one.path)?.code ?? '');
  if (error instanceof Error && error.name === 'ConfigValidationError') {
    return ['A setting in this shell is wrong, so I did not begin:', ...text.split('\n').filter((line) => line.startsWith(' - ')).map((line) => `  ${line}`)];
  }
  if (error instanceof Error && error.name === 'Error' && !all[0]!.code) return [error.message]; // said for a person already
  return [text.split('\n')[0] || 'That did not work.', '   To see more: ARRA_VERBOSE=1 arra ...'];
}
