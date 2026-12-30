/** An answer as a person reads it: the words of the note first, then who said it and when. */
import { ask, type Answer, type Found } from './ask.ts';
import { showed } from './forget.ts';
import { bringUpToDate } from './read-say.ts';
import { at, faint, say } from './say.ts';
import { said } from './voice.ts';

/** "yesterday", "12 July". */
const day = (note: Found) => said(note.at).replace(/^on /, '');

/** "you told me yesterday", "an agent told me on 12 July", "~/notes/2026-03-22.md, 22 March". */
const whose = (note: Found) => (note.told
  ? `${note.told === 'you' ? 'you' : 'an agent'} told me ${said(note.at)}`
  : `${at(note.file ?? note.source)}, ${day(note)}`);

/** The older note is not said to be over, only that it came before: now and then the newer one is about another part of the same thing. */
const lines = (note: Found, set = ''): string[] => [
  `${set}${note.line}`, faint(`${set}   ${whose(note)}`),
  ...(note.before ? [`${set}Before that, ${said(note.before.at)}: ${note.before.line}`] : []),
  ...(note.newer ? [`${set}Newer, and much like it (${day(note.newer)}): ${note.newer.line}`] : []),
];
const below = (notes: Found[]) => notes.flatMap((note) => lines(note, '   '));

const HOW = {
  empty: [], meaning: [],
  words: ['I search by words only: try a word that stands in the note.'],
  away: ['What finds a note by its meaning does not answer now, so I searched by words only.'],
};

export function answerLines({ level, notes, by }: Answer): string[] {
  const [first, ...others] = notes;
  if (by === 'empty') return ['I know nothing yet.', '   To give me a folder of notes: arra ~/notes', '   To tell me something: arra remember "..."'];
  if (level === 'sure') return [...lines(first!), ...(others.length ? ['Also:', ...below(others)] : [])];
  if (level === 'unsure') return ['I am not sure. This comes nearest:', ...below(notes), ...(by === 'away' ? HOW.away : [])];
  if (first) return ['I found no note about that. The nearest I have:', ...below(notes), ...HOW[by]];
  return ['I found no note about that.', ...HOW[by], '   To tell me: arra remember "..."'];
}

export async function askCommand(question: string): Promise<number> {
  await bringUpToDate();
  const answer = await ask(question);
  showed(answer.notes[0]?.id ?? null);
  say(...answerLines(answer));
  return answer.level === 'nothing' ? 1 : 0;
}
