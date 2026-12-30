/**
 * The rule of every command that ends in a commit or a push of a vault repo: while a private space's file lies in the vault,
 * or in a commit that waits there, nothing is copied, removed, committed or pushed. To take such a file out is for the owner:
 * a sync that removes it for him commits and pushes at once, says "-4", and the pushed history still has every word.
 */
import type { Database } from 'bun:sqlite';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { firstCommitOf, privateFilesToPush } from './git-history.ts';
import { fromPsi, privateFilesOf, type AskOptions } from './private-copies.ts';

export const HISTORY_KEEPS = 'What was committed before stays in the git history of the vault: deleting a file there does not take it out of the history.';

/** The message has numbers only, because it goes into answers and logs. The names are for the owner's own terminal. */
export class PrivateFilesInVault extends Error {
  constructor(message: string, readonly files: string[]) { super(`${message} ${HISTORY_KEEPS}`); this.name = 'PrivateFilesInVault'; }
}

export interface VaultCheck {
  /** Shared lists that name private notes: never in the commit, and never removed. */
  lists: string[];
  /** Private files git still has and the work tree does not: the owner took them out. */
  takenOut: string[];
}

export function refusePrivateFiles(sqlite: Database, vaultPath: string, opts: AskOptions = {}): VaultCheck {
  if (privateSpaces().size === 0) return { lists: [], takenOut: [] };
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: vaultPath, encoding: 'utf-8', maxBuffer: 1 << 28 });
  const files = [...new Set(listed.split('\0'))].filter(Boolean).map((relativePath) => ({ relativePath, fullPath: path.join(vaultPath, relativePath) }));
  const asked: AskOptions = { ...opts, firstSeen: (file) => firstCommitOf(vaultPath, file.relativePath), roots: [...(opts.roots ?? []), vaultPath, ...projectRoots(vaultPath, files.map((file) => file.relativePath))] };
  const theirs = privateFilesOf(sqlite, files, asked);
  const names = (there: boolean, kind: string) => [...theirs].filter(([file, is]) => is === kind && fs.existsSync(file.fullPath) === there).map(([file]) => file.relativePath).sort();
  const notes = names(true, 'note');
  if (notes.length) {
    throw new PrivateFilesInVault(`The vault repo holds ${notes.length} file(s) of a private space: nothing was copied, removed, committed or pushed. Take them out first: 'notes move-private-files' moves the ones a private note's row or trace names; 'git rm --cached' takes one that already lies in ψ/tenants/<space>/ out of git and keeps it; any other one you move to a folder outside the vault. Then run this again.`, notes);
  }
  refuseWaitingCommits(sqlite, vaultPath, asked);
  return { lists: names(true, 'list'), takenOut: names(false, 'note') };
}

/** A push takes along every commit that waits, also one this command did not make. */
function refuseWaitingCommits(sqlite: Database, vaultPath: string, opts: AskOptions = {}): void {
  const files = privateFilesToPush(sqlite, vaultPath, opts);
  if (files.length) throw new PrivateFilesInVault(`Commits of the vault repo that were never pushed hold ${files.length} file(s) of a private space or a list of their names: nothing was copied, removed, committed or pushed. Take them out of those commits first.`, files);
}

/** The projects of these vault files, in the vault and beside it: the move's journal lies in the ψ of the project. */
function projectRoots(vaultPath: string, files: string[]): string[] {
  const projects = new Set(files.filter(fromPsi).map((file) => file.split('/').slice(0, 3)).filter((parts) => !parts.includes('ψ')).map((parts) => parts.join('/')));
  return [...projects].flatMap((project) => [path.join(vaultPath, project), path.resolve(vaultPath, '../../..', project)]);
}

/** For a command in a terminal: the refusal with its list, exit 1. Any other error goes on. */
export function orSayWhich<T>(act: () => T): T {
  try { return act(); } catch (error) {
    if (!(error instanceof PrivateFilesInVault)) throw error;
    console.error(`${error.message}\n${error.files.map((file) => `  ${file}`).join('\n')}`);
    process.exit(1);
  }
}
