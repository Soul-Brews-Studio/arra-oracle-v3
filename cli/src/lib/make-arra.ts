/** Opens an arra where one lives, and makes the own one when something is given to it for the first time. */
import fs from 'node:fs';
import path from 'node:path';
import { at, typed } from '../../../src/own/say.ts';
import { Refused, troubleLines } from '../../../src/own/trouble.ts';
import { refuseInATest } from './name-arra.ts';
import { otherArra, otherArraSeen } from './other-arra.ts';
import { arraIn, isFree, isOurs, namesAnother, ownRoot, settingsFile, type Env, type OwnArra } from './own-arra.ts';

/** What went wrong, for a page. That may be before the own arra was named (its folder could not be made), and trouble.ts speaks of its place. */
export function whatWentWrong(error: unknown): string {
  process.env.ORACLE_REPO_ROOT = ownRoot();
  return troubleLines(error);
}

/** The arra that lives in this folder, or null. One that is there and cannot be opened is an error that says what to type. */
export function openArra(root: string): OwnArra | null {
  const found = arraIn(root), file = settingsFile(root);
  if (found === 'unreadable') {
    try { fs.accessSync(file, fs.constants.R_OK); } catch (error) { throw new Refused(whatWentWrong(error)); } // closed, and not damaged
    throw new Refused(`I cannot read ${at(file)}, which says what folders I read. Your notes are files and are not touched.
   Put it aside, then give me your folders again: mv ${typed(file)} ${typed(`${file}.old`)}`);
  }
  if (!found && !fs.existsSync(root) && fs.lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Refused(`${at(root)} is a link to ${at(fs.readlinkSync(root))}, and that is not there now.
   If it is on another disk, connect it and type the same once more.`);
  }
  return found;
}

/** No arra answered an older command, or an agent. Has this machine no other one either? Yours that cannot be opened is an error then, with what to type. */
export function noneHere(env: Env = process.env): boolean {
  const root = ownRoot(env), dataDir = path.join(root, '.arra');
  if (otherArraSeen(env) || env.ORACLE_HTTP_URL?.trim() || namesAnother(env, { root, dataDir })) return false;
  return !openArra(root);
}

/**
 * `say`: what a person reads about it. (Beside an agent it must not go where the program's own words go.) `seen`: what otherArra() said, where it was asked
 * already.
 */
export async function makeArra(root: string, say: (line: string) => void, seen?: string | null): Promise<OwnArra> {
  refuseInATest();
  if (!isFree(root) && !isOurs(root)) {
    throw new Refused('~/arra and ~/arra-notes are something else already, and I need one of them. Rename one, then type the same once more.');
  }
  const other = seen === undefined ? await otherArra() : seen, file = settingsFile(root), draft = `${file}.${process.pid}`;
  const settings = { version: 1, name: 'arra', createdAt: new Date().toISOString(), vaults: [], folders: [root], ...(other && { apart: true }) };
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); // one person's notes: nobody else looks in
  fs.chmodSync(path.dirname(file), 0o700); // also where the folder was there, and empty
  fs.writeFileSync(draft, `${JSON.stringify(settings, null, 2)}\n`);
  try { fs.linkSync(draft, file); } catch (error) { // it is there whole, or not at all
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; // another window was a moment faster: that one counts
  } finally { fs.unlinkSync(draft); }
  say(`I live in ${at(root)}: what you tell me is kept there. Your folders are only read.`);
  if (other) say(`(${other} It stays as it is, and so do the older commands.)`);
  return arraIn(root) as OwnArra;
}
