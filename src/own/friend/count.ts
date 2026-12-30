/**
 * What counts as right. Strict, because a person believes what is said first:
 *
 *   it was told         the right note is said first, in the version that holds now, and the words that stand there hold the answer. With "I am not sure"
 *                       before it, it is right too, and counted on a line of its own. "I found no note" is a miss, also with the right one named as the nearest
 *   it was never told   only "I found no note" is right, "I am not sure" is not
 *
 * Sure and wrong is everything that was said as sure and is not right: that is what costs trust.
 */
import { STRANGER, type Asked } from './asking.ts';

export type Verdict =
  | 'right'
  | 'other words' /** the right note, and words of it that do not answer */
  | 'the old one' /** what held before */
  | 'another note'
  | 'no note' /** "I found no note", and it was told */
  | 'never told' /** something was shown for what nobody told */
  | 'a stranger'; /** a note of somebody else's life */

/** Without spaces, marks of Markdown and capitals: a line on the screen is set otherwise than in its file. */
const bare = (text: string) => text.normalize('NFC').replace(/[\s*_`]+/g, '').toLowerCase();

export function verdictOf({ question, level, shown: [first], line }: Asked): Verdict {
  if (level === 'nothing') return question.answer === null ? 'right' : 'no note';
  if (first === STRANGER) return 'a stranger';
  if (question.answer === null) return 'never told';
  if (first === question.answer) return bare(line).includes(bare(question.says ?? '')) ? 'right' : 'other words';
  return first === question.old ? 'the old one' : 'another note';
}

export const isRight = (one: Asked): boolean => verdictOf(one) === 'right';
export const wasTold = (one: Asked): boolean => one.question.answer !== null;
export const isSure = (one: Asked): boolean => one.level === 'sure';
export const sureAndWrong = (one: Asked): boolean => isSure(one) && !isRight(one);
/** The right note stood there: first, below it, or as the nearest under "I found no note". */
export const onTheScreen = ({ question: { answer }, shown, beside }: Asked): boolean => answer !== null && [...shown, ...beside].includes(answer);
