/**
 * Throw-away arras for the measurement, one for each made-up life, all below one temporary folder. They search as the person's own arra does and share
 * nothing else with it: no index, no note, no name in the environment that leads to it, and each has a home of its own, for a question is always answered
 * from the arra in the home. Every step runs in a process of its own, so what one of them was told, the next one has to find in the files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { scratchDir } from '@/cli/scratch-dir.ts';
import { configPath, loadVectorConfig, VECTOR_CONFIG_FILE } from '@/vector/config.ts';
import { splitNotes, type Life } from './lives.ts';

/** What one process does with its arra (live.ts). */
export type Step = 'tell' | 'ask' | 'again' | 'prompt';
export interface MadeUpArra {
  /** Runs one step to its end and gives what it found. */
  step<T>(name: Step): Promise<T>;
  /** The whole command a person types, from its start to its end, in ms. */
  command(question: string): Promise<number>;
}

/** Names that lead to the index, the notes or the spaces of the one who measures, or to another arra. */
const LEADS_AWAY = /^(?:ORACLE_(?:DATA_DIR|REPO_ROOT|DB_PATH|VECTOR_\w+_PATH|PRIVATE_SPACES|TENANT\w*|API|HTTP_URL)|DATABASE_URL|NEO_ARRA_API|ARRA_A[PT]\w*)$/;
const LIMIT = 180_000; // ms, for one step

/** How the person's arra searches, without the places where its vectors lie: those of the made-up lives must not land there. */
export const withoutPlaces = (config: string): string => JSON.stringify(JSON.parse(config, (key, value) => (key === 'dataPath' ? undefined : value)));

function madeUpArra(root: string, notes: string, life: Life): MadeUpArra {
  const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => !LEADS_AWAY.test(name)));
  /** `good`: the exit codes of a program that did what it was asked. */
  async function run(program: string[], good: number[], names: Record<string, string> = {}): Promise<string> {
    const env = { ...environment, HOME: path.dirname(root), ...names }, itself = { cwd: root, env, timeout: LIMIT, detached: true };
    const child = Bun.spawn([process.execPath, ...program], { ...itself, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
    const stop = () => { try { process.kill(-child.pid); } catch { /* it has just ended */ } };
    process.prependOnceListener('exit', stop); // with all that it started, or they would go on alone, and make their folder again
    const [out, wrong, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    process.off('exit', stop);
    if (child.signalCode === 'SIGTERM') throw new Error(`it took longer than ${LIMIT / 1000} s`);
    if (child.signalCode) throw new Error(`its program ended by ${child.signalCode}`);
    if (!good.includes(code)) throw new Error(wrong.trim().split('\n').at(-1) || `its program ended with ${code}`);
    return out;
  }
  fs.mkdirSync(path.join(root, '.arra'), { recursive: true });
  const about = { version: 1, name: life, createdAt: new Date().toISOString(), vaults: [], folders: [root, notes] };
  fs.writeFileSync(path.join(root, '.arra', 'arra.json'), JSON.stringify(about));
  if (loadVectorConfig()) fs.writeFileSync(path.join(root, '.arra', VECTOR_CONFIG_FILE), withoutPlaces(fs.readFileSync(configPath(), 'utf8')));
  fs.mkdirSync(notes);
  for (const { date, id, text } of splitNotes(life).written) fs.writeFileSync(path.join(notes, `${date} ${id}.md`), `${text}\n`);
  return {
    async step<T>(name: Step) {
      const out = await run([path.join(import.meta.dir, 'live.ts'), name, life], [0], { ORACLE_DATA_DIR: path.join(root, '.arra'), ORACLE_REPO_ROOT: root });
      return JSON.parse(out.trim().split('\n').at(-1)!) as T;
    },
    async command(question) {
      const started = performance.now();
      await run([path.join(import.meta.dir, '../../../cli/src/cli.ts'), question], [0, 1]); // 1 is "I have no note"
      return performance.now() - started;
    },
  };
}

/** The folder goes when the work is done, or stopped: what lies in it was made up here, and the next measurement makes it again. */
export async function withMadeUpArras<T>(work: (arraFor: (life: Life) => MadeUpArra) => Promise<T>): Promise<T> {
  const { dir, away } = scratchDir('arra-friend-'), place = fs.realpathSync(dir);
  process.once('exit', away); // stopped: once more, when the programs in it have been ended
  try {
    return await work((life) => madeUpArra(path.join(place, life, 'arra'), path.join(place, life, 'notes'), life));
  } finally { process.off('exit', away); away(); }
}
