/**
 * What `arra friend` prints: what a person needs in one sentence, what they must know before they look at any number, their own questions, then the numbers
 * and a few examples. All of it fits the smallest usual window, 80 letters wide and 24 lines high, or the sentence on top would be the first thing to go.
 * Every number is rounded against me: 77.9 of 100 right are "about 77", 2.1 wrong are "about 3", and 4 ms are 0.01 s.
 */
import { count } from '../say.ts';
import type { Round } from './asking.ts';
import { notesOf, type Life } from './lives.ts';
import { everyMiss, fewMisses } from './misses.ts';
import type { OwnNotes } from './own-notes.ts';
import { ownLines, type OwnResult } from './own-questions.ts';
import { tallyOf, type Share, type Tally } from './tally.ts';

/** What could not be measured, and why. `again`: of this life only the last round, after `arra again`. */
export interface Failed { what: Life | 'the time of a question'; why: string; again?: boolean }
export interface Results {
  rounds: Round[];
  /** How this arra searches, as `arra` says it. */
  how: string;
  failed?: Failed[];
  /** How long a question took, each time in ms. */
  times?: { prompt: number[]; command: number[] };
  /** The person's own questions, and their own notes. */
  own?: OwnResult | null;
  notes?: OwnNotes;
}

const inHundred = ([some, all]: Share, round: (n: number) => number) => round((100 * some) / all);
const counted = ([some, all]: Share) => `(${some} of ${all})`;
const row = (name: string, n: number, more: string) => `   ${name.padEnd(24)}${String(n).padStart(3)} ${more}`;
const shareRow = (name: string, [some, all]: Share, more = '') => row(name, some, `of ${all}${more && ` ${more}`}`);
const seconds = (ms: number) => (Math.ceil(ms / 10) / 100).toFixed(2);
const middle = (times: number[]) => seconds([...times].sort((a, b) => a - b)[times.length >> 1] ?? 0);
const slowest = (times: number[]) => seconds(Math.max(...times));

const headline = ({ right, sureAndWrong }: Tally): string[] => [
  `Of 100 things you ask me, about ${inHundred(right, Math.floor)} are answered right ${counted(right)}.`,
  sureAndWrong[1] ? `When I sound sure, I am wrong about ${inHundred(sureAndWrong, Math.ceil)} times in 100 ${counted(sureAndWrong)}.` : 'I never sound sure.',
];

/** None of these may be true of an arra that is of use. */
function warnings({ told, never, atOnce, dayAfter, afterAgain, strangers }: Tally): string[] {
  const forgot = (then: Share | null, when: string) => (then && atOnce[0] - then[0] > Math.max(1, atOnce[0] / 10)
    ? [`I forget. Right at once: ${atOnce[0]} of ${atOnce[1]}, after ${when}: ${then[0]}.`] : []);
  return [
    ...(told[0] ? [] : ['I found nothing of what I was told.']),
    ...(never.nothing ? [] : ['I answer even what nobody ever told me. Do not trust me.']),
    ...forgot(dayAfter, 'closing and opening'),
    ...forgot(afterAgain, '"arra again"'),
    ...(strangers ? [`I mix people up. ${count(strangers, 'answer')} came from the notes of somebody else.`] : []),
  ].map((line) => `Careful: ${line}`);
}

const speed = ({ prompt, command }: NonNullable<Results['times']>) =>
  `   a question takes ${middle(prompt)} s at the prompt (up to ${slowest(prompt)}), as a command ${middle(command)} (${slowest(command)})`;

function numbers(tally: Tally, details: boolean): string[] {
  const { never, kinds, dayAfter, afterAgain } = tally, asked = never.nothing + never.unsure + never.sure;
  const ofLives = (name: string, right: Share, sure: Share) => (right[1] ? [shareRow(name, right, `right, ${sure[0]} of ${sure[1]} sure ones wrong`)] : []);
  return [
    shareRow('what I was told', tally.told, 'right'),
    row('   after "I am not sure"', tally.toldUnsure, 'of these right ones'),
    shareRow('   in the same words', kinds.plain),
    shareRow('   in other words', kinds.otherwords),
    shareRow('   in the other language', kinds.otherlang),
    shareRow('   changed since', kinds.changed),
    ...(details ? [shareRow('   from a long note', tally.longNotes), row('right note, wrong lines', tally.wrongLines, 'times, not counted as right')] : []),
    shareRow('what nobody told me', [never.nothing, asked], `"I found no note", ${never.unsure} not sure, ${never.sure} sure`),
    shareRow('on the screen', tally.onTheScreen, 'the right note, first or below it'),
    shareRow('told, then closed', tally.atOnce, `at once, ${dayAfter[0]} reopened${afterAgain ? `, ${afterAgain[0]} after "arra again"` : ''}`),
    ...ofLives('lives kept back', tally.kept, tally.keptSureAndWrong),
    ...ofLives('lives my rules never saw', tally.unseen, tally.unseenSureAndWrong),
  ];
}

function noteLines({ asked, lost, times }: OwnNotes): string[] {
  if (!asked) return [];
  return [
    shareRow('your own notes', [asked - lost.length, asked], `found by their own words, ${middle(times)} s each`),
    ...lost.slice(0, 3).map((name) => `      not found: ${name}`),
  ];
}

/** One line for each reason: what goes wrong for one life mostly goes wrong for all of them. */
function notMeasured(failed: Failed[]): string[] {
  const all = new Map<string, string[]>();
  for (const { what, why, again } of failed) {
    const reason = `${again ? ' after "arra again"' : ''} (${why})`;
    all.set(reason, [...(all.get(reason) ?? []), what]);
  }
  return [...all].map(([reason, names]) => `Not measured: ${names.join(', ')}${reason}.`);
}

export function report({ rounds, how, failed = [], times, own, notes }: Results, { all = false, kept = false } = {}): string[] {
  if (!rounds.length) return ['I could not measure anything.', ...notMeasured(failed)];
  const tally = tallyOf(rounds), lives = count(rounds.length, 'made-up life', 'made-up lives');
  const things = rounds.reduce((sum, { life }) => sum + notesOf(life).length, 0);
  return [
    ...headline(tally), ...warnings(tally), ...(own ? ownLines(own, all) : []), '',
    `Measured now on ${lives}: ${things} notes told, ${tally.right[1]} questions asked.`, how,
    ...(tally.away ? [`The embedder did not answer ${count(tally.away, 'time')}: there I searched by words only.`] : []), ...notMeasured(failed),
    ...numbers(tally, all || kept), ...(times ? [speed(times)] : []), ...(notes ? noteLines(notes) : []),
    ...(all || kept ? everyMiss(rounds, kept) : own?.missed.length ? [] : fewMisses(rounds)), // the person's own misses stand on top, and say more
    ...(own ? [] : ['Your own questions say more than mine: arra friend me']),
  ];
}
