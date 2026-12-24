/**
 * What `arra friend` prints: what a person needs in one sentence, what he must know before he looks at any number, his own questions, then the numbers and a
 * few examples. It fits a screen. A share is rounded against me: 77.9 of 100 right are "about 77", 2.1 wrong are "about 3".
 */
import { count } from '../say.ts';
import type { Round } from './asking.ts';
import { notesOf, type Life } from './lives.ts';
import { everyMiss, fewMisses } from './misses.ts';
import type { OwnNotes } from './own-notes.ts';
import { ownLines, type OwnResult } from './own-questions.ts';
import { tallyOf, type Share, type Tally } from './tally.ts';

export interface Results {
  rounds: Round[];
  /** How this arra searches, as `arra` says it. */
  how: string;
  /** Lives that could not be measured, and why. */
  failed?: Array<{ life: Life; why: string }>;
  /** How long a question took, each time in ms. */
  times?: { prompt: number[]; command: number[] };
  /** The person's own questions, and his own notes. */
  own?: OwnResult | null;
  notes?: OwnNotes;
}

const inHundred = ([some, all]: Share, round: (n: number) => number) => round((100 * some) / all);
const row = (name: string, n: number, more: string) => `   ${name.padEnd(24)}${String(n).padStart(3)} ${more}`;
const shareRow = (name: string, [some, all]: Share, more = '') => row(name, some, `of ${all}${more && ` ${more}`}`);
const seconds = (ms: number) => (ms / 1000).toFixed(2);
const middle = (times: number[]) => [...times].sort((a, b) => a - b)[times.length >> 1] ?? 0;
const speed = (times: number[], where: string) => `${seconds(middle(times))} s ${where} (at most ${seconds(Math.max(...times))})`;

/** Two lines: each stays whole in a small window. */
export function headline({ right, sureAndWrong }: Tally): string[] {
  const wrong = sureAndWrong[1] ? `When I sound sure, I am wrong about ${inHundred(sureAndWrong, Math.ceil)} times in 100.` : 'I never sound sure.';
  return [`Of 100 things you ask me, about ${inHundred(right, Math.floor)} are answered right.`, wrong];
}

/** None of these may be true of an arra that is of use. */
export function warnings({ told, never, atOnce, dayAfter, afterAgain, strangers }: Tally): string[] {
  const forgot = ([right]: Share, when: string) => (atOnce[0] - right > Math.max(1, atOnce[0] / 10)
    ? [`I forget. What I was told: ${atOnce[0]} of ${atOnce[1]} right at once, ${right} after ${when}.`] : []);
  return [
    ...(!told[0] ? ['I found nothing of what I was told.'] : told[0] < told[1] / 2 ? ['I found less than half of what I was told.'] : []),
    ...(never.nothing ? [] : ['I never said "I have no note", not even about what nobody told me. Do not trust me.']),
    ...forgot(dayAfter, 'I was closed and opened again'),
    ...forgot(afterAgain, '"arra again"'),
    ...(strangers ? [`I mix people up. ${count(strangers, 'answer')} came from the notes of somebody else.`] : []),
  ].map((line) => `Careful: ${line}`);
}

function numbers(tally: Tally): string[] {
  const { never, kinds, dayAfter, afterAgain, kept, keptSureAndWrong } = tally, asked = never.nothing + never.unsure + never.sure;
  return [
    shareRow('sure and wrong', tally.sureAndWrong, 'times I sounded sure'),
    shareRow('what I was told', tally.told, 'right'),
    row('   after "I am not sure"', tally.toldUnsure, 'of these right ones'),
    shareRow('   in the same words', kinds.plain),
    shareRow('   in other words', kinds.otherwords),
    shareRow('   in the other language', kinds.otherlang),
    shareRow('   changed since', kinds.changed),
    shareRow('   from a long note', tally.longNotes),
    ...(tally.wrongLines ? [row('right note, wrong lines', tally.wrongLines, 'times, not counted as right')] : []),
    shareRow('what nobody told me', [never.nothing, asked], `"I have no note", ${never.unsure} not sure, ${never.sure} sure`),
    shareRow('on the screen', tally.onTheScreen, 'the right note, first or below it'),
    shareRow('told, then closed', tally.atOnce, `right at once, ${dayAfter[0]} opened again, ${afterAgain[0]} after "arra again"`),
    ...(kept[1] ? [shareRow('lives kept back', kept, `right, ${keptSureAndWrong[0]} of ${keptSureAndWrong[1]} sure ones wrong`)] : []),
  ];
}

function noteLines({ asked, lost, times }: OwnNotes): string[] {
  if (!asked) return [];
  return [
    shareRow('your own notes', [asked - lost.length, asked], `found by their own words, ${seconds(middle(times))} s each`),
    ...lost.slice(0, 3).map((name) => `      not found: ${name}`),
  ];
}

export function report({ rounds, how, failed = [], times, own, notes }: Results, { all = false, kept = false } = {}): string[] {
  const notMeasured = failed.map(({ life, why }) => `Not measured: ${life} (${why}).`);
  if (!rounds.length) return ['I could not measure anything.', ...notMeasured];
  const tally = tallyOf(rounds), lives = count(rounds.length, 'made-up life', 'made-up lives');
  const things = rounds.reduce((sum, { life }) => sum + notesOf(life).length, 0);
  return [
    ...headline(tally), ...warnings(tally), ...(own ? ownLines(own) : []), '',
    `Measured now on ${lives}: ${things} notes told, closed, opened again, ${tally.right[1]} questions.`, how,
    ...(tally.away ? [`The embedder did not answer ${count(tally.away, 'time')}: there I searched by words only.`] : []), ...notMeasured, '',
    ...numbers(tally),
    ...(times ? [`   ${'one question takes'.padEnd(24)}${speed(times.prompt, 'at the prompt')}, ${speed(times.command, 'as a command')}`] : []),
    ...(notes ? noteLines(notes) : []),
    ...(all || kept ? everyMiss(rounds, kept) : fewMisses(rounds)),
    ...(own ? [] : ['Your own questions say more than mine: arra friend me']),
  ];
}
