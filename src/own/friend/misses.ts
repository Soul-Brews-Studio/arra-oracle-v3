/**
 * What went wrong, in words: a few examples for the page, or every miss with the note that would have been right. The questions of a life that is not `open`
 * are printed for `--kept` only: whoever makes a rule for the answer reads this page, and those lives are worth something only to one who does not know them.
 */
import { dayWords } from '../say.ts';
import type { Asked, Round } from './asking.ts';
import { isRight, isSure, sureAndWrong } from './count.ts';
import { LIVES, notesOf } from './lives.ts';

const FEW = 2;
/** Letters of a question and of an answer, where both have to stand on one line of a small window. */
const BRIEF = 26;
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
/** Cut at a space, when there is one near the end: Thai has few. */
export function cut(text: string, room: number): string {
  const line = oneLine(text), space = line.lastIndexOf(' ', room);
  return line.length <= room ? line : `${line.slice(0, space > room / 2 ? space : room)} ...`;
}

const SAID = { sure: 'I was sure:', unsure: 'I was not sure:', nothing: 'I said that I found no note.' };
const whatISaid = ({ level, line }: Asked, room: number) => (level === 'nothing' ? SAID.nothing : `${SAID[level]} ${cut(line, room)}`);

/** The words that would have answered, with a few before them, and their day. */
function rightWords({ life, question }: Asked): string {
  if (question.answer === null) return '"I found no note about that."';
  const { text, date } = notesOf(life).find((note) => note.id === question.answer)!, line = oneLine(text);
  const at = line.indexOf(oneLine(question.says ?? '')), from = at > 60 ? line.indexOf(' ', at - 50) + 1 : 0;
  return `${from ? '... ' : ''}${cut(line.slice(from), 130)} (${dayWords(date)})`;
}

/** The ones I was sure of first: they cost trust. */
const missesOf = (asked: Asked[]) => asked.filter((one) => !isRight(one)).sort((a, b) => Number(sureAndWrong(b)) - Number(sureAndWrong(a)));

export function fewMisses(rounds: Round[]): string[] {
  const misses = missesOf(rounds.filter(({ life }) => LIVES[life] === 'open').flatMap((round) => round.dayAfter));
  if (!misses.length) return [];
  const few = misses.slice(0, FEW).map((one) => `   "${cut(one.question.q, BRIEF)}" ${whatISaid(one, BRIEF)}`);
  return ['What went wrong (every miss: arra friend --all):', ...few];
}

export function everyMiss(rounds: Round[], kept: boolean): string[] {
  return rounds.flatMap(({ life, dayAfter }) => {
    const misses = missesOf(dayAfter), sure = dayAfter.filter(isSure), wrong = sure.filter(sureAndWrong).length;
    const title = `${life}: ${dayAfter.length - misses.length} of ${dayAfter.length} right, ${wrong} of ${sure.length} sure ones wrong.`;
    if (LIVES[life] !== 'open' && !kept) return ['', `${title} Kept back: whoever sets my limits does not read its misses (arra friend --kept).`];
    return ['', title, ...misses.flatMap((one) => [`   "${one.question.q}"`, `      ${whatISaid(one, 130)}`, `      Right is: ${rightWords(one)}`])];
  });
}
