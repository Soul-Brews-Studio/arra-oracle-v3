/** What `arra again` prints. Beside run.ts, not in it: this must run before anything opens the index, which is about to give its place to another one. */
import fs from 'node:fs';
import path from 'node:path';
import type { Done, WentBack } from './again.ts';
import { takeTurn } from './at-work.ts';
import { missedIn } from './left-out.ts';
import { allPutAside, indexSize, mb, oldDir, putLeftoversAside, sizeOf } from './old-indexes.ts';
import { today } from './place-and-day.ts';
import { at, count, dayWords, isPerson, say, typed } from './say.ts';
import { TIDY } from './tidy-say.ts';
import { trouble } from './trouble.ts';

const BACK = '   arra again --back';
const notes = (n: number) => count(n, 'note');

/** Notes of before that are not in the new index, and where their words are. */
function without(files: string[], what: string, words: string): string[] {
  if (!files.length) return [];
  const some = `${files.slice(0, 3).map(at).join(', ')}${files.length > 3 ? ', ...' : ''}`;
  return [`${count(files.length, 'file')} ${files.length === 1 ? 'is' : 'are'} ${what} (${some}). ${words}`];
}

function away({ folder, notes: n, shut }: Done['away'][number]): string {
  const known = n ? `I still know its ${notes(n)}.` : `I read it when ${shut ? 'I may' : 'it is'}.`;
  return shut ? `I may not open ${at(folder)} now. ${known} What helps: arra ${typed(folder)}` : `${at(folder)} is not there now. ${known}`;
}

const MEANING: Record<Done['meaning'], string> = {
  none: '', new: '',
  kept: 'does not answer now: what I know of the meaning of your notes is from before. When it answers, type: arra',
  part: 'does not answer now: I find notes by their words only. When it answers, type: arra',
};

const ONLY_THERE = 'What stood only in the old one is not in it: how often a note was used, and what an agent wrote in no file.';

const ONCE = 'The meaning of all notes was asked for anew, this once: next time I take over what did not change.';

/** What is not in the new index, or not as it could be, and why. One line each. */
function butNot(done: Done, dataDir: string): string[] {
  const gone = done.gone.filter((file) => !fs.existsSync(file)), empty = done.gone.filter((file) => !gone.includes(file));
  return [
    ...without(gone, 'gone', `I kept the words in ${at(path.join(dataDir, 'put-aside', today()))}`),
    ...without(empty, 'no note any more', 'The index of before still has the words.'),
    ...done.away.map(away),
    ...done.leftOut.map((one) => missedIn(one.folder, one.missed)),
    ...(MEANING[done.meaning] ? [`${done.model} ${MEANING[done.meaning]}`] : []),
    ...(done.was === 'damaged' ? [ONLY_THERE] : []),
    ...(done.vectors?.unknown ? [ONCE] : []),
  ].map((line) => `   ${line}`);
}

const DID: Record<Done['was'], string> = {
  whole: 'I read your files again and made a new index', none: 'There was no index. I made one from your files',
  damaged: 'My index was damaged. I made a new one from your files',
};
function made(done: Done, dataDir: string, seconds: number): string[] {
  const { was, before, after, aside } = done, known = `${notes(after)}${was === 'whole' ? `, ${before.toLocaleString('en-US')} before` : ''}`;
  const old = { whole: [`The index of before lies in ${at(aside)}. To go back to it:`, BACK], damaged: [`The damaged one lies in ${at(aside)}.`], none: [] };
  return [`${DID[was]}: ${known}, in ${seconds.toFixed(1)} s.`, ...butNot(done, dataDir), ...old[was]];
}

function ago(since: Date): string {
  const minutes = Math.floor((Date.now() - since.getTime()) / 60_000), hours = Math.floor(minutes / 60);
  if (hours >= 48) return `${count(Math.floor(hours / 24), 'day')} ago`;
  return hours >= 2 ? `${count(hours, 'hour')} ago` : minutes > 0 ? `${count(minutes, 'minute')} ago` : 'just now';
}
function wentBack({ notes: n, since, was, aside }: WentBack): string[] {
  const undo = { whole: ['To undo that:', BACK], damaged: [`The damaged one lies in ${at(aside)}.`], none: [] };
  return [
    `I went back to the index I put aside ${ago(since)} (${dayWords(today(since))}, ${since.toTimeString().slice(0, 5)}): ${notes(n)}.`,
    'What changed in your files since then I read at your next question.', ...undo[was],
  ];
}

const WORTH_SAYING = 100 * 1024 * 1024;
/** Old indexes add up, and none is ever deleted here. So it is said when there are many, or when they take more of the disk than the one in use. */
function howMany(dataDir: string): string[] {
  const n = allPutAside(dataDir).length, dir = oldDir(dataDir), size = sizeOf(dir);
  if (n <= 3 && (size < WORTH_SAYING || size <= indexSize(dataDir))) return [];
  const lie = n === 1 ? `The index of before takes ${mb(size)}, more than the one in use. ` : `${n} indexes of before lie in ${at(dir)}, ${mb(size)} together. `;
  return [`${lie}I never delete one${n > 1 ? `. To move the older ones to the Trash: ${TIDY}` : ': move it away when you do not need it.'}`];
}

export async function againCommand(dataDir: string, root: string, { back = false, all = false } = {}): Promise<number> {
  const started = performance.now(), show = (line: string) => { if (isPerson()) process.stdout.write(`\r${line}\x1b[K`); };
  let lines: string[], code = 0, left: string[] = [], endTurn = () => {};
  try {
    endTurn = takeTurn(dataDir);
    left = putLeftoversAside(dataDir);
    const { again, goBack } = await import('./again.ts'); // it checks the settings when it is loaded, and may stop there
    lines = back ? wentBack(await goBack(dataDir, root, show)) : made(await again(dataDir, root, show, all), dataDir, (performance.now() - started) / 1000);
    lines.push(...howMany(dataDir));
  } catch (error) {
    lines = [`I changed nothing. ${trouble(error)}`];
    code = 1;
  } finally { endTurn(); }
  if (isPerson()) process.stdout.write('\r\x1b[K');
  say(...lines, ...left.map((one) => `A start-over before this one was ended half way. What it left lies in ${at(one)}: nothing uses it.`));
  return code;
}
