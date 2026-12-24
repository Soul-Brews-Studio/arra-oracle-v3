/**
 * What a run did to each file, in the space's own folder, so the next run can finish it. A line `{from,to,sha256,copy}` is
 * written before the copy; `{done:<to>}` once the old file is out of the shared folder. From then on a file under the old
 * name is somebody's new one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { journalEntries, MOVE_JOURNAL as JOURNAL } from '@/indexer/moved-files.ts';

export interface Entry { from: string; to: string; /** Of the old file. */ sha256: string; /** Of the copy, when lines were put into its head. */ copy?: string; /** The root `from` is relative to, when it is not the notes root: a vault repo. */ base?: string }
/** Did a run make this text itself, as a copy of an earlier state of the file? Then the file it copied has replaced it since. */
export function wasCopied(root: string, to: string, sha256: string): boolean {
  try { return fs.readFileSync(path.join(areaOf(root, to), JOURNAL), 'utf-8').split('\n').some((line) => line.includes(JSON.stringify(to)) && [`"sha256":"${sha256}"`, `"copy":"${sha256}"`].some((entry) => line.includes(entry))); } catch { return false; }
}
const areaOf = (root: string, to: string) => path.resolve(root, to.split('/memory/')[0]!);

export function append(root: string, to: string, line: Entry | { done: string }): void {
  const file = path.join(areaOf(root, to), JOURNAL);
  let half = false; // a run that was killed in the middle of a line: the next one starts on its own line
  try { const text = fs.readFileSync(file); half = text.length > 0 && text.at(-1) !== 10; } catch { /* the first line */ }
  synced(file, `${half ? '\n' : ''}${JSON.stringify(line)}\n`, 'a');
}

const textOf = (root: string, space: string) => { try { return fs.readFileSync(path.join(root, 'ψ', 'tenants', space, JOURNAL), 'utf-8'); } catch { return ''; } };
/** Lines nobody can read whole: what they said is not known, so the count is not 0 while one is there. */
export const unreadLines = (root: string, space: string): number => journalEntries(textOf(root, space)).unread;

/** Every move of a space, the last line of each `to` counting; `done` when its old file is out of the way. `after`: without that many entries of its beginning. */
export function readJournal(root: string, space: string, after = 0): Array<Entry & { done: boolean }> {
  const out = new Map<string, Entry & { done: boolean }>();
  for (const entry of journalEntries(textOf(root, space)).entries.slice(after) as Array<Partial<Entry> & { done?: string }>) {
    if (entry.done) { const known = out.get(entry.done); if (known) known.done = true; }
    else if (entry.from && entry.to && entry.sha256) out.set(entry.to, { ...(entry as Entry), done: false });
  }
  return [...out.values()];
}

/** Every space a move took files home to, and how many entries its journal has: it only grows, so what comes after them is a later move's. */
export function journalLengths(root: string): Record<string, number> {
  let spaces: string[] = [];
  try { spaces = fs.readdirSync(path.join(root, 'ψ', 'tenants')); } catch { /* nothing was moved here */ }
  return Object.fromEntries(spaces.map((space) => [space, journalEntries(textOf(root, space)).entries.length] as const).filter(([, entries]) => entries > 0));
}

/** Where the old file waits between "out of the shared folder" and "compared and gone". No `.md`: no index run reads it. */
export const heldPath = (root: string, to: string) => path.join(areaOf(root, to), `.held-${path.basename(to, '.md')}`);

/** Write and flush. */
export function synced(file: string, data: string | Uint8Array, flag: 'a' | 'w' | 'wx'): void {
  const fd = fs.openSync(file, flag);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

/** Flush a folder, so that a new name in it outlives a power cut. */
export function syncedDir(dir: string): void {
  const fd = fs.openSync(dir, 'r');
  try { fs.fsyncSync(fd); } catch { /* not every file system can */ } finally { fs.closeSync(fd); }
}
