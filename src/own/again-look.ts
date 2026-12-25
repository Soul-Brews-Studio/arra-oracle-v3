/**
 * What `arra again` makes sure of before it touches anything: that no other start-over is at work, that nobody has the index open, that the notes are there,
 * that there is room. Each refusal is a sentence for the person who typed it.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { IN_USE, letGo, openToReplace } from '@/cli/notes/hold-db.ts';
import { REPO_ROOT } from '@/config.ts';
import { acquireSyncLock } from '@/vault/sync-lock.ts';
import { LOCK } from './at-work.ts';
import { isGone, placesOf } from './note-places.ts';
import { indexSize, mb, oldDir, sizeOf } from './old-indexes.ts';
import { at, count, typed } from './say.ts';
import { Refused, troubleOf } from './trouble.ts';
import { openIn } from './who-has-it.ts';

export function takeTurn(): { release(): void } {
  try { return acquireSyncLock(LOCK); } catch (error) {
    if (!/already running|EEXIST/.test(String(error))) throw error;
    throw new Refused('Another start-over is at work just now.');
  }
}

/** `damaged` is only what SQLite calls so, or a file without a table of notes. `none`: there is no such file. */
export type Was = 'whole' | 'damaged' | 'none';
/** An agent that asked something has the index open for some seconds more (agent.ts). */
const PATIENCE = 10_000;
/** The index in use, held so that nobody else opens it before it is let go. A damaged one cannot always be held. */
export async function holdIndex(file: string): Promise<{ held: Database | null; was: Was }> {
  for (const end = performance.now() + PATIENCE; ;) {
    const found = hold(file);
    if (found) return found;
    const { said, soon } = openIn(file);
    if (!soon || performance.now() > end) throw new Refused(said);
    await Bun.sleep(100);
  }
}
/** Null: another program has it open. */
function hold(file: string): { held: Database | null; was: Was } | null {
  if (!fs.existsSync(file)) return { held: null, was: 'none' };
  let held: Database | null = null;
  try {
    fs.accessSync(file, fs.constants.W_OK); // SQLite would call that a disk error
    held = openToReplace(file);
    const { integrity_check: said } = held.query('PRAGMA integrity_check').get() as { integrity_check: string };
    const notes = held.query("SELECT 1 FROM sqlite_master WHERE name = 'oracle_documents'").get();
    return { held, was: said === 'ok' && notes ? 'whole' : 'damaged' };
  } catch (error) {
    if (troubleOf(error) === 'damaged') return { held, was: 'damaged' };
    if (held) letGo(held);
    if ((error as Error).message !== IN_USE) throw error;
    return null;
  }
}

/**
 * A disk that is not connected looks as if its notes were deleted. When more than half of the files I know are not there, that is what I take it for. What is
 * missing below my own folder does not count: that folder is here, so somebody took the files away. Nor what may not be opened now: those notes stay known.
 */
export function stopIfGone(held: Database): void {
  const names = held.query("SELECT DISTINCT source_file AS f FROM oracle_documents WHERE created_by IN ('mine', 'oracle_learn')").all() as Array<{ f: string }>;
  const placeOf = placesOf(), places = names.flatMap((row) => placeOf(row.f) ?? []);
  const gone = places.filter((one) => one.folder !== REPO_ROOT && isGone(one.file));
  if (gone.length * 2 <= places.length) return;
  const by = new Map<string, number>();
  for (const { folder } of gone) by.set(folder, (by.get(folder) ?? 0) + 1);
  const [most] = [...by].sort((a, b) => b[1] - a[1])[0]!;
  const bring = fs.existsSync(most) ? ` && arra ${typed(most)}` : '';
  throw new Refused(`${gone.length} of ${count(places.length, 'note file')} are not there now, ${by.size > 1 ? 'most of them' : 'all of them'} in ${at(most)}. `
    + `Is a disk not connected? If they are gone for good, type: arra forget ${typed(most)}${bring}`);
}

/** A copy of the words, the new vectors, and what SQLite writes beside them while it works. */
export function stopIfFull(dataDir: string): void {
  const { bavail, bsize } = fs.statfsSync(dataDir), free = bavail * bsize, need = indexSize(dataDir) * 3 + 20 * 1024 * 1024, old = sizeOf(oldDir(dataDir));
  if (free >= need) return;
  const room = old ? `The indexes of before take ${mb(old)} in ${at(oldDir(dataDir))}: move away what you do not need` : 'Make room';
  throw new Refused(`This needs ${mb(need)} of room on the disk, and ${mb(free)} are free. ${room}, and type this again.`);
}
