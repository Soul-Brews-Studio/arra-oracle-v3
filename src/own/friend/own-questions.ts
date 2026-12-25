/**
 * The questions a person asks of their own notes, in `.arra/friend.jsonl`. Only they can read the file, no pack takes it, and `arra again` leaves it. One line
 * for each question, which may also be written by hand, and one for each time they were asked, so that a drop shows:
 *
 *   {"q": "where is the spare key", "note": "~/notes/2026-03-05.md"}          "note": null when it was never told: then "I found no note" is right
 *   {"day": "2026-12-25", "right": ["where is the spare key"], "wrong": []}
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { unlogged } from '@/server/logging.ts';
import { quietly } from '../app.ts';
import { ask, type Answer } from '../ask.ts';
import { today } from '../place-and-day.ts';
import { at, count, dayWords } from '../say.ts';
import { cut } from './misses.ts';

export interface OwnQuestion { q: string; note: string | null }
export interface Day { day: string; right: string[]; wrong: string[] }
interface Missed extends OwnQuestion {
  /** What I answered instead. */
  said: string;
  /** The last day on which I had it right. */
  rightOn?: string;
}
export interface OwnResult {
  today: Day;
  /** The time before. */
  before?: Day;
  /** How many of the right ones came after "I am not sure". */
  unsure: number;
  missed: Missed[];
  /** Not asked: the file that answered them is not there any more. */
  gone: OwnQuestion[];
  /** Lines of the file that I cannot read, by their number. */
  unread: number[];
}

export const ownFile = (): string => path.join(ORACLE_DATA_DIR, 'friend.jsonl');

/** Adds one line, and keeps the file to its owner, also one that was made by hand. */
export function add(line: OwnQuestion | Day): void {
  const file = ownFile(), before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  fs.appendFileSync(file, `${before && !before.endsWith('\n') ? '\n' : ''}${JSON.stringify(line)}\n`, { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

const isQuestion = (line: Partial<OwnQuestion>): line is OwnQuestion =>
  typeof line.q === 'string' && line.q.trim() !== '' && (line.note === null || typeof line.note === 'string');
const isDay = (line: Partial<Day>): line is Day => typeof line.day === 'string' && Array.isArray(line.right) && Array.isArray(line.wrong);
const parsed = (line: string): Partial<OwnQuestion & Day> => { try { return JSON.parse(line) as Partial<OwnQuestion & Day> ?? {}; } catch { return {}; } };

export function readOwn(): { questions: OwnQuestion[]; days: Day[]; unread: number[] } {
  const questions: OwnQuestion[] = [], days: Day[] = [], unread: number[] = [], text = fs.existsSync(ownFile()) ? fs.readFileSync(ownFile(), 'utf8') : '';
  for (const [n, line] of text.split('\n').entries()) {
    const said = parsed(line);
    if (isQuestion(said)) questions.push(said);
    else if (isDay(said)) days.push(said);
    else if (line.trim()) unread.push(n + 1);
  }
  return { questions, days, unread };
}

/** The file a person means: with ~, or from the folder of this arra. */
const placeOf = (note: string) => path.resolve(REPO_ROOT, note.startsWith('~/') ? path.join(process.env.HOME || os.homedir(), note.slice(2)) : note);
const real = (file: string) => { try { return fs.realpathSync(file); } catch { return file; } };
export const isFile = (note: string | null, file: string | null): boolean => note !== null && file !== null && real(placeOf(note)) === real(file);

/** Right when the note that was meant is said first, or stands right under the newer one that is said before it. */
const answers = ({ level, notes: [first] }: Answer, note: string | null) => (level === 'nothing' ? note === null
  : isFile(note, first?.file ?? null) || isFile(note, first?.before?.file ?? null));
const SAID = { sure: 'I was sure:', unsure: 'I was not sure:' };
const whatISaid = ({ level, notes }: Answer) => (level === 'nothing' ? 'I said that I found no note.' : `${SAID[level]} ${cut(notes[0]!.line, 80)}`);

/** Asks them all and writes down what came of it. In the index nothing changes by it: no use is counted, no search is written down. */
export async function askOwn(): Promise<OwnResult | null> {
  const { questions, days, unread } = readOwn(), gone = questions.filter(({ note }) => note !== null && !fs.existsSync(placeOf(note)));
  if (!questions.length && !unread.length) return null;
  const now: Day = { day: today(), right: [], wrong: [] }, missed: Missed[] = [];
  let unsure = 0;
  for (const { q, note } of questions.filter((one) => !gone.includes(one))) {
    const answer = await quietly(() => unlogged(() => ask(q))), right = answers(answer, note);
    now[right ? 'right' : 'wrong'].push(q);
    if (right && answer.level === 'unsure') unsure++;
    if (!right) missed.push({ q, note, said: whatISaid(answer), rightOn: days.filter(({ right: were }) => were.includes(q)).at(-1)?.day });
  }
  if (now.right.length + now.wrong.length) add(now);
  return { today: now, before: days.at(-1), unsure, missed, gone, unread };
}

/** On the page: so many, and so many letters of each, where every line of it has to fit a small window. */
const FEW = 2, BRIEF = 38;
const share = ({ right, wrong }: Day) => `${right.length} of ${right.length + wrong.length}`;
/** The ones that were right once come first: something was lost there. `all`: every one, with what I said instead. */
export function ownLines({ today: now, before, unsure, missed, gone, unread }: OwnResult, all = false): string[] {
  const asked = now.right.length + now.wrong.length, lost = missed.filter((one) => one.rightOn), others = missed.filter((one) => !one.rightOn);
  const shown = [...lost, ...others].slice(0, all ? undefined : FEW), more = missed.length - shown.length;
  const linesOf = ({ q, note, said, rightOn }: Missed) => {
    const what = `   ${rightOn ? `Right on ${dayWords(rightOn)}, wrong now` : 'Wrong'}: "${all ? q : cut(q, BRIEF)}"`;
    return all ? [`${what}. ${note === null ? 'You never told me that.' : `You meant ${note}`}`, `      ${said}`] : [what];
  };
  return [
    ...(asked ? [`Your own ${count(asked, 'question')}: ${now.right.length} right${unsure ? ` (${unsure} not sure)` : ''}.${
      before ? ` On ${dayWords(before.day)}: ${share(before)}.` : ''}`] : []),
    ...shown.flatMap(linesOf), ...(shown.length && !all ? [`   ${more ? `And ${more} more. ` : ''}What I said instead: arra friend --all`] : []),
    ...gone.map(({ q, note }) => `   Not asked: "${q}". Its note is not there any more: ${note}`),
    ...(unread.length ? [`   I cannot read line ${unread.join(', ')} of ${at(ownFile())}.`] : []),
  ];
}
