/** An answer as a person reads it: the words of the note first, then whose they are and of which day. */
import { ask, type Answer, type Found } from './ask.ts';
import { showed } from './forget.ts';
import { bringUpToDate } from './read-say.ts';
import { at, dayWords, faint, say } from './say.ts';

const from = (note: Found) => `${note.told === 'you' ? 'you told me' : note.told ? 'an agent told me' : at(note.file ?? note.source)}, ${dayWords(note.day)}`;
const HOW = { empty: '', meaning: '', words: ' (I search by words only: try a word that stands in the note.)', away: ' (The embedder does not answer now, so I searched by words only.)' };
export function answerLines({ level, notes, by }: Answer): string[] {
  if (by === 'empty') return ['I know nothing yet.', '   To give me a folder of notes: arra ~/notes', '   To tell me something: arra remember "..."'];
  if (level === 'nothing') return [`I have no note about that.${HOW[by]}`, `   To tell me: arra remember "..."`];
  const [first, ...rest] = notes, line = (note: Found) => [note.line, faint(`   ${from(note)}`)];
  if (level === 'unsure') return ['I am not sure. This comes nearest:', ...notes.flatMap((note) => [`   ${note.line}`, faint(`      ${from(note)}`)])];
  return [...line(first!), ...(first!.before ? [`Before that (${dayWords(first!.before.day)}): ${first!.before.line}`] : []), ...(rest.length ? ['Also:', ...rest.flatMap((note) => [`   ${note.line}`, faint(`      ${from(note)}`)])] : [])];
}

export async function askCommand(question: string): Promise<number> {
  await bringUpToDate();
  const answer = await ask(question);
  showed(answer.notes[0]?.id ?? null);
  say(...answerLines(answer));
  return answer.level === 'nothing' ? 1 : 0;
}
