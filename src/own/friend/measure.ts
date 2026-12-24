/**
 * `arra friend`: how good is it for a person? It is given four made-up lives (Thai, English and mixed, short and long notes, some of it changed later), closed, opened again, and asked through
 * the same door and with the same rules as a person's own arra. Every number is counted here and now, and what went wrong is named.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { setUpMeaning } from '../meaning.ts';
import { count, say } from '../say.ts';
import { lines, LIVES, type Asked, type Life } from './live.ts';
import { ownNotes } from './own-notes.ts';

const KINDS: Array<[kind: string, name: string]> = [['plain', 'in the same words'], ['otherwords', 'in other words'], ['otherlang', 'in the other language'], ['changed', 'that changed since']];

/** One life, in a throw-away arra: told by one process, asked by the next. */
async function live(life: Life): Promise<Asked[]> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-friend-')), config = path.join(ORACLE_DATA_DIR, 'vector-server.json');
  const step = async (name: 'tell' | 'ask') => {
    const run = Bun.spawn([process.execPath, path.join(import.meta.dir, 'live.ts'), name, life], { env: { ...process.env, ORACLE_DATA_DIR: path.join(root, '.arra'), ORACLE_REPO_ROOT: root, ORACLE_DB_PATH: '', ORACLE_PRIVATE_SPACES: '' }, stdout: 'pipe', stderr: 'pipe' });
    const [out, wrong] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()]);
    if (await run.exited) throw new Error(`The measurement did not run: ${wrong.trim().split('\n').at(-1)}`);
    return out;
  };
  try {
    fs.mkdirSync(path.join(root, '.arra'));
    fs.writeFileSync(path.join(root, '.arra', 'arra.json'), JSON.stringify({ version: 1, name: 'friend', createdAt: new Date().toISOString(), vaults: [], folders: [root] }));
    if (fs.existsSync(config)) fs.copyFileSync(config, path.join(root, '.arra', 'vector-server.json'));
    await step('tell');
    return JSON.parse((await step('ask')).trim().split('\n').at(-1)!) as Asked[];
  } finally { fs.rmSync(root, { recursive: true }); } // made up and made here: the next measurement makes it again
}

export function report(asked: Asked[], model: string | undefined, things: number): string[] {
  const first = (one: Asked) => one.shown[0] === one.answer, of = (some: Asked[], all: Asked[]) => `${some.length} of ${all.length}`.padEnd(9);
  const real = asked.filter((one) => one.answer), none = asked.filter((one) => !one.answer), right = real.filter(first), missed = real.filter((one) => !first(one)), claimed = (one: Asked) => one.level === 'sure';
  const wrong = [...missed.filter(claimed), ...none.filter(claimed)], told = real.filter((one) => one.told), kept = asked.filter((one) => LIVES[one.life].kept), ms = asked.map((one) => one.ms).sort((a, b) => a - b);
  const keptReal = kept.filter((one) => one.answer), keptNone = kept.filter((one) => !one.answer), names = (title: string, all: string[]) => (all.length ? ['', title, ...all.slice(0, 8), ...(all.length > 8 ? [`   and ${all.length - 8} more`] : [])] : []);
  return [
    `I was told ${things} things of four made-up lives, closed, opened again, and asked ${asked.length} questions. I searched ${model ? `by words and by meaning (${model})` : 'by words only: no embedder runs on this machine'}.`, '',
    `   ${of(right, real)} found: the right note stood first`, ...KINDS.map(([kind, name]) => { const all = real.filter((one) => one.kind === kind); return `      ${of(all.filter(first), all)} ${name}`; }),
    `   ${of(right.filter((one) => one.level === 'unsure'), right)} of these I showed with "I am not sure"`,
    `   ${of(none.filter((one) => !claimed(one)), none)} had no answer, and I did not claim one`,
    `   ${of(wrong, asked)} I was sure and wrong`,
    `   ${of(told.filter(first), told)} about what was told by "remember", after closing and opening`,
    `   ${`${ms[ms.length >> 1]!.toFixed(0)} ms`.padEnd(9)} for a question, ${ms.at(-1)!.toFixed(0)} ms for the slowest`, '',
    `Of the two lives whose questions nobody looked at while my rules were made: ${of(keptReal.filter(first), keptReal).trim()} found, ${of(keptNone.filter((one) => !claimed(one)), keptNone).trim()} not claimed.`,
    ...names('Sure and wrong:', wrong.map((one) => `   "${one.q}" I said: ${one.line}`)), ...names('Not found:', missed.map((one) => `   "${one.q}"`)),
  ];
}

export async function friendCommand(): Promise<number> {
  const model = await setUpMeaning(), asked: Asked[] = [];
  for (const life of Object.keys(LIVES) as Life[]) asked.push(...await live(life));
  say(...report(asked, model, (Object.keys(LIVES) as Life[]).reduce((sum, life) => sum + lines(`${life}.jsonl`).length, 0)));
  const own = await ownNotes();
  if (own.asked) say('', `Your own ${count(own.all, 'note')}: I asked for ${own.asked} of them with four of their own words and found ${own.found}, ${own.ms.toFixed(0)} ms each. (It says whether anything is lost, not whether I understand you.)`, ...own.lost.slice(0, 3).map((name) => `   not found: ${name}`));
  return 0;
}
