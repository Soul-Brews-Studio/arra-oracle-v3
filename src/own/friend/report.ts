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

export interface Results {
  rounds: Round[];
  /** How this arra searches, as `arra` says it. */
  how: string;
  /** Lives that could not be measured, and why. */
  failed?: Array<{ life: Life; why: string }>;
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
  const forgot = ([right]: Share, when: string) => (atOnce[0] - right > Math.max(1, atOnce[0] / 10)
    ? [`I forget. Right at once: ${atOnce[0]} of ${atOnce[1]}, after ${when}: ${right}.`] : []);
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
  const { never, kinds, dayAfter, afterAgain, kept, keptSureAndWrong } = tally, asked = never.nothing + never.unsure + never.sure;
  return [
    shareRow('what I was told', tally.told, 'right'),
    row('   after "I am not sure"', tally.toldUnsure, 'of these right ones'),
    shareRow('   in the same words', kinds.plain),
    shareRow('   in other words', kinds.otherwords),
    shareRow('   in the other language', kinds.otherlang),
    shareRow('   changed since', kinds.changed),
    shareRow('   from a long note', tally.longNotes),
    ...(details ? [row('right note, wrong lines', tally.wrongLines, 'times, not counted as right')] : []),
    shareRow('what nobody told me', [never.nothing, asked], `"I have no note", ${never.unsure} not sure, ${never.sure} sure`),
    shareRow('on the screen', tally.onTheScreen, 'the right note, first or below it'),
    shareRow('told, then closed', tally.atOnce, `at once, ${dayAfter[0]} reopened, ${afterAgain[0]} after "arra again"`),
    ...(kept[1] ? [shareRow('lives kept back', kept, `right, ${keptSureAndWrong[0]} of ${keptSureAndWrong[1]} sure ones wrong`)] : []),
  ];
}

function noteLines({ asked, lost, times }: OwnNotes): string[] {
  if (!asked) return [];
  return [
    shareRow('your own notes', [asked - lost.length, asked], `found by their own words, ${middle(times)} s each`),
    ...lost.slice(0, 3).map((name) => `      not found: ${name}`),
  ];
}

export function report({ rounds, how, failed = [], times, own, notes }: Results, { all = false, kept = false } = {}): string[] {
  const notMeasured = failed.map(({ life, why }) => `Not measured: ${life} (${why}).`);
  if (!rounds.length) return ['I could not measure anything.', ...notMeasured];
  const tally = tallyOf(rounds), lives = count(rounds.length, 'made-up life', 'made-up lives');
  const things = rounds.reduce((sum, { life }) => sum + notesOf(life).length, 0);
  return [
    ...headline(tally), ...warnings(tally), ...(own ? ownLines(own, all) : []), '',
    `Measured now on ${lives}: ${things} notes told, ${tally.right[1]} questions asked.`, how,
    ...(tally.away ? [`The embedder did not answer ${count(tally.away, 'time')}: there I searched by words only.`] : []), ...notMeasured,
    ...numbers(tally, all || kept), ...(times ? [speed(times)] : []), ...(notes ? noteLines(notes) : []),
    ...(all || kept ? everyMiss(rounds, kept) : own?.missed.length ? [] : fewMisses(rounds)), // the person's own misses stand on top, and say more
    ...(own ? [] : ['Your own questions say more than mine: arra friend me']),
  ];
}
