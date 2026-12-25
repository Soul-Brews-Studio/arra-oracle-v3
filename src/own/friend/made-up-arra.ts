/**
 * Throw-away arras for the measurement, one for each made-up life, all below one temporary folder. They search as the person's own arra does and share
 * nothing else with it: no index, no note, no name in the environment that leads to it, and each has a home of its own, for a question is always answered
 * from the arra in the home. Every step runs in a process of its own, so what one of them was told, the next one has to find in the files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { scratchDir } from '@/cli/scratch-dir.ts';
import { configPath, loadVectorConfig, VECTOR_CONFIG_FILE } from '@/vector/config.ts';
import type { Asked } from './asking.ts';
import { splitNotes, type Life } from './lives.ts';

/** What one process does with its arra (live.ts). */
export type Step = 'tell' | 'ask' | 'again';
export interface MadeUpArra {
  /** Runs one step to its end and gives what it found. */
  step(name: Step): Promise<Asked[]>;
  /** How long a person waits for an answer, in ms: to `arra <question>`, and to a line at the prompt, which is worked on by a program of its own, too. */
  command(question: string): Promise<number>;
  prompt(question: string): Promise<number>;
}

/** Names that lead to the index, the notes or the spaces of the one who measures, or to another arra. */
const LEADS_AWAY = /^(?:ORACLE_(?:DATA_DIR|REPO_ROOT|DB_PATH|VECTOR_\w+_PATH|PRIVATE_SPACES|TENANT\w*|API|HTTP_URL)|DATABASE_URL|NEO_ARRA_API|ARRA_A[PT]\w*)$/;
const LIMIT = 180_000; // ms, for one step

/** How the person's arra searches, without the places where its vectors lie: those of the made-up lives must not land there. */
export const withoutPlaces = (config: string): string => JSON.stringify(JSON.parse(config, (key, value) => (key === 'dataPath' ? undefined : value)));

function madeUpArra(home: string, life: Life): MadeUpArra {
  const root = path.join(home, 'arra'), notes = path.join(home, 'notes');
  const environment = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !LEADS_AWAY.test(name))), HOME: home, TMPDIR: home };
  /** `good`: the exit codes of a program that did what it was asked. */
  async function run(program: string[], good: number[], names: Record<string, string> = {}): Promise<string> {
    const itself = { cwd: root, env: { ...environment, ...names }, detached: true };
    const child = Bun.spawn([process.execPath, ...program], { ...itself, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
    /** With all that it started, or they would go on alone, and make their folder again. */
    const stop = () => { try { process.kill(-child.pid); } catch { /* it has just ended */ } }, late = setTimeout(stop, LIMIT);
    process.prependOnceListener('exit', stop);
    const [out, wrong, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    process.off('exit', stop);
    clearTimeout(late);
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
  async function timeOf(program: string[], names?: Record<string, string>): Promise<number> {
    const started = performance.now();
    await run(program, [0, 1], names); // 1 is "I found no note"
    return performance.now() - started;
  }
  const cli = path.join(import.meta.dir, '../../../cli/src');
  return {
    async step(name) {
      const out = await run([path.join(import.meta.dir, 'live.ts'), name, life], [0], { ORACLE_DATA_DIR: path.join(root, '.arra'), ORACLE_REPO_ROOT: root });
      return JSON.parse(out.trim().split('\n').at(-1)!) as Asked[];
    },
    command: (question) => timeOf([path.join(cli, 'cli.ts'), question]),
    prompt: (question) => timeOf([path.join(cli, 'commands/own-line.ts')], { ARRA_LINE: question }),
  };
}

/** The folder goes when the work is done, or stopped: what lies in it was made up here, and the next measurement makes it again. */
export async function withMadeUpArras<T>(work: (arraFor: (life: Life) => MadeUpArra) => Promise<T>): Promise<T> {
  const { dir, away } = scratchDir('arra-friend-'), place = fs.realpathSync(dir);
  /** Stopped: the programs in it were ended a moment ago, and until then they went on writing. */
  const forGood = () => { for (let n = 0; n < 20; n++) { Bun.sleepSync(20); if (!fs.existsSync(place)) return; away(); } };
  process.once('exit', forGood);
  try { return await work((life) => madeUpArra(path.join(place, life), life)); } finally { process.off('exit', forGood); away(); }
}
