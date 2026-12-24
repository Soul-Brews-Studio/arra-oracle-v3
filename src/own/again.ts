/**
 * `arra again`: throw the index away and read everything again, so that a slip costs nothing.
 *
 *   1. It looks before it touches anything (again-look.ts), and nobody else can open the index until it is done: what they put into it would be lost.
 *   2. The index is copied into a workspace beside it, and another process works on the copy: it reads every file anew, gives each note back what no file
 *      knows, and compares (again-read.ts). A damaged index is not copied, nor one that cannot be opened: then everything is read from the files.
 *   3. Only then the new one and the old one change places, and the old one stays whole in `.arra/before/<time>` (old-indexes.ts).
 *
 * `arra again --back` is the last step alone, with the index that was put aside last. Whenever one of them is killed there is the old index or the new one.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { integrityCheck } from '@/cli/data/copy-db.ts';
import { letGo, openToReplace } from '@/cli/notes/hold-db.ts';
import { holdIndex, stopIfFull, stopIfGone, takeTurn, type Was } from './again-look.ts';
import type { Again, Back, Said } from './again-read.ts';
import { workspace } from './at-work.ts';
import { LIST, newOldName, oldIndexes, PARTS, SETTINGS, takePlace, VECTORS, WORDS } from './old-indexes.ts';
import { at } from './say.ts';
import { Refused } from './trouble.ts';

/** An index that cannot be opened: the one in use is then given up, and one of before is left where it lies. */
class Unusable extends Refused {}
type Show = (line: string) => void;
/** The index in use, held so that nobody else opens it, and whether somebody stops this: with Ctrl-C, by closing the window, by a shutdown. */
interface Turn { held: Database | null; was: Was; stop: AbortSignal }

/** One start-over at a time. A signal lets it clear up: until the two indexes change places nothing has changed, and that takes no time. */
async function alone<T>(dataDir: string, work: (turn: Turn) => Promise<T>): Promise<T> {
  const lock = takeTurn(), signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const, stopping = new AbortController(), stop = () => stopping.abort();
  for (const signal of signals) process.on(signal, stop);
  try {
    const { held, was } = holdIndex(path.join(dataDir, WORDS));
    try { return await work({ held, was, stop: stopping.signal }); } finally { if (held) letGo(held); }
  } finally {
    lock.release();
    for (const signal of signals) process.off(signal, stop);
  }
}

interface Inner { what: 'copy' | 'new' | 'back'; at: string; root: string; show: Show; stop: AbortSignal; env?: Record<string, string> }
/** Runs the inner half on the index in `at`. When it is stopped it ends at once, with all it started: it works on a copy. */
async function inner<T extends Again | Back>({ what, at, root, show, stop, env: more }: Inner): Promise<T> {
  const env = { ...process.env, ORACLE_DATA_DIR: at, ORACLE_REPO_ROOT: root, ORACLE_DB_PATH: '', ...more };
  const run = Bun.spawn([process.execPath, path.join(import.meta.dir, 'again-read.ts'), what], { env, stdout: 'pipe', stderr: 'pipe', detached: true });
  const end = () => { try { process.kill(-run.pid, 'SIGKILL'); } catch { /* they have all ended by themselves */ } }, wrong = new Response(run.stderr).text();
  let rest = '', said: Said | undefined;
  stop.addEventListener('abort', end);
  try {
    for await (const part of run.stdout.pipeThrough(new TextDecoderStream())) {
      const lines = (rest + part).split('\n');
      rest = lines.pop()!;
      for (const line of lines) if (line.startsWith('step ')) show(line.slice(5)); else if (line.startsWith('{')) said = JSON.parse(line) as Said;
    }
    await run.exited;
  } finally { end(); }
  if (stop.aborted) throw new Refused('You stopped me.');
  if (!said && run.signalCode) throw new Refused(`Something ended my reading (${run.signalCode}). Type this again.`);
  if (!said) throw new Error(/^\s*(?:\w*[Ee]rror): (.+)$/m.exec(await wrong)?.[1] ?? `reading ended with ${run.exitCode}`);
  if ('stop' in said) throw new (said.unusable ? Unusable : Refused)(said.stop);
  letGo(openToReplace(path.join(at, WORDS))); // everything in one file, nothing beside it
  if (integrityCheck(path.join(at, WORDS)) !== 'ok') throw new Refused('The new index did not come out whole.');
  return said as T;
}

/** `aside`: where the index of before lies now. */
export interface Done extends Again { was: Was; aside: string }

export const again = (dataDir: string, root: string, show: Show): Promise<Done> => alone(dataDir, async ({ held, was: found, stop }) => {
  if (found === 'whole') stopIfGone(held!);
  stopIfFull(dataDir);
  const work = workspace(dataDir), here = (name: string) => path.join(dataDir, name), there = (name: string) => path.join(work, name);
  const read = (what: 'copy' | 'new') => inner<Again>({ what, at: work, root, show, stop });
  const prepare = () => {
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work, { mode: 0o700 });
    for (const name of [LIST, SETTINGS]) if (fs.existsSync(here(name))) fs.copyFileSync(here(name), there(name));
    fs.mkdirSync(here('put-aside'), { recursive: true });
    fs.symlinkSync(here('put-aside'), there('put-aside')); // the words of what is gone are kept where they always are
  };
  let was = found, done: Again | undefined;
  try {
    prepare();
    if (was === 'whole') {
      held!.query('VACUUM INTO ?').run(there(WORDS));
      try { done = await read('copy'); } catch (error) {
        if (!(error instanceof Unusable)) throw error;
        was = 'damaged';
        prepare();
      }
    }
    done ??= await read('new');
    if (!fs.existsSync(here(SETTINGS)) && fs.existsSync(there(SETTINGS))) fs.copyFileSync(there(SETTINGS), here(SETTINGS)); // an embedder was found
    for (const name of fs.readdirSync(work)) if (![LIST, SETTINGS, ...PARTS].includes(name)) fs.rmSync(there(name), { recursive: true });
    if (done.meaning === 'kept') fs.rmSync(there(VECTORS), { recursive: true, force: true }); // then those in use stay in use
    if (was === 'damaged' && fs.existsSync(here(VECTORS))) fs.mkdirSync(there(VECTORS), { recursive: true }); // here not: nobody knows whose they are
    const aside = newOldName(dataDir, was === 'damaged' ? '-damaged' : '');
    fs.mkdirSync(path.dirname(aside), { recursive: true });
    fs.renameSync(work, aside);
    takePlace(dataDir, aside, 'other');
    return { ...done, was, aside };
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
});

/** `since`: when the index that is used again was put aside. */
export interface WentBack extends Back { was: Was; aside: string; since: Date }

export const goBack = (dataDir: string, root: string, show: Show): Promise<WentBack> => alone(dataDir, async ({ was, stop }) => {
  const old = oldIndexes(dataDir).reverse().find((one) => one.whole && integrityCheck(path.join(one.at, WORDS)) === 'ok');
  if (!old) throw new Refused('There is no index of before to go back to.');
  const list = fs.readFileSync(path.join(dataDir, LIST), 'utf8'), { folders = [] } = JSON.parse(list) as { folders?: string[] };
  const back = await inner<Back>({ what: 'back', at: old.at, root, show, stop, env: { ARRA_FOLDERS: JSON.stringify(folders) } }).catch((error) => {
    throw error instanceof Unusable ? new Refused(`I cannot open ${at(old.at)} any more. Move it away, and type this again for an older one.`) : error;
  });
  fs.writeFileSync(path.join(old.at, LIST), list); // it holds no note of another folder any more, and soon the index of now lies there
  const aside = newOldName(dataDir, was === 'damaged' ? '-damaged' : '');
  fs.renameSync(old.at, aside);
  takePlace(dataDir, aside, 'in use');
  return { ...back, was, aside, since: old.since };
});
