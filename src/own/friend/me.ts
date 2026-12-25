/**
 * `arra friend me`: shows five of the person's own notes, one after the other, and writes down how he would ask for each a month from now. They are asked only
 * when he is through, so that no answer teaches him how to ask the next one.
 */
import { createInterface } from 'node:readline';
import { sqlite } from '@/db/index.ts';
import { openRows } from '@/indexer/closed-notes.ts';
import { withoutExpansions } from '@/search/acronyms.ts';
import { FTS_CONTENT_BY_ID } from '@/search/fts-lookup.ts';
import { dayOf } from '../day-of-note.ts';
import { fileOf } from '../folders.ts';
import { today } from '../place-and-day.ts';
import { bringUpToDate } from '../read-say.ts';
import { at, count, dayWords, isPerson, say } from '../say.ts';
import { add, askOwn, isFile, ownFile, ownLines, readOwn } from './own-questions.ts';

const FIVE = 5;
/** Letters: what is shown of a note, and the least it must have to be asked for. */
const ROOM = 300, LEAST = 20;
export interface OwnNote { file: string; day: string; text: string }

const anyOf = <T>(all: T[]): T => all[Math.floor(Math.random() * all.length)]!;
const wordsOf = (id: string) => withoutExpansions((sqlite.prepare(FTS_CONTENT_BY_ID).get(id) as { content: string } | null)?.content ?? '').trim();

/** Any five that have no question yet. A long note lies in pieces: any one of them, or he would be asked for beginnings only. */
export function notesToAsk(): OwnNote[] {
  const open = `d.superseded_by IS NULL${openRows(sqlite)}`;
  const rows = sqlite.query(`SELECT d.id, d.source_file AS f FROM oracle_documents d WHERE ${open}`).all() as Array<{ id: string; f: string }>;
  const pieces = new Map<string, string[]>(), { questions } = readOwn(), out: OwnNote[] = [];
  for (const { id, f } of rows) pieces.set(f, [...pieces.get(f) ?? [], id]);
  for (const left = [...pieces.keys()]; left.length && out.length < FIVE;) {
    const name = anyOf(left), id = anyOf(pieces.get(name)!), file = fileOf(name), text = wordsOf(id);
    left.splice(left.indexOf(name), 1);
    if (!file || (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < LEAST || questions.some(({ note }) => isFile(note, file))) continue;
    out.push({ file, text, day: today(new Date(dayOf(id, file))) });
  }
  return out;
}

function shown({ file, day, text }: OwnNote): string[] {
  const some = text.length <= ROOM ? text : `${text.slice(0, Math.max(text.lastIndexOf(' ', ROOM), ROOM / 2))} ...`;
  return [`${at(file)}, ${dayWords(day)}`, ...some.split('\n').filter((line) => line.trim()).map((line) => `   ${line}`)];
}

/**
 * Asks at the keyboard; null when he ends it (Ctrl-D, Ctrl-C). At the prompt of `arra` another reader listens to the same keys: it hears nothing until this one
 * is done, or it would take each question as one for itself.
 */
async function atTheKeys(work: (next: () => Promise<string | null>) => Promise<void>): Promise<void> {
  const { stdin, stdout } = process, raw = stdin.isRaw === true;
  const others = stdin.listeners('keypress') as Array<(...args: unknown[]) => void>;
  for (const other of others) stdin.off('keypress', other);
  const keys = createInterface({ input: stdin, output: stdout }), ended = new Promise<null>((done) => { keys.once('close', () => done(null)); });
  try {
    await work(() => Promise.race([ended, new Promise<string>((done) => { keys.question('> ', done); })]));
  } finally {
    keys.close();
    for (const other of others) stdin.on('keypress', other);
    if (others.length) { stdin.setRawMode(raw); stdin.resume(); }
  }
}

const BY_HAND = () => [
  'To be asked about your own notes, type at a terminal: arra friend me',
  `Or write the questions yourself, one on each line of ${at(ownFile())}:`,
  '   {"q": "where is the spare key", "note": "~/notes/2026-03-05.md"}',
  '"q" is how you will ask a month from now, "note" the file that says it. For something you never told me: "note": null',
];

export async function askMe(): Promise<number> {
  if (!isPerson()) { say(...BY_HAND()); return 1; }
  await bringUpToDate();
  const notes = notesToAsk();
  if (!notes.length) {
    say(readOwn().questions.length ? 'Every note I know has its question.' : 'I know no note of yours yet. To give me a folder: arra ~/notes');
    return 1;
  }
  say(`${count(notes.length, 'note')} of yours, one after the other. How will you ask for each a month from now? Enter alone leaves one out.`);
  let kept = 0;
  await atTheKeys(async (next) => {
    for (const [n, note] of notes.entries()) {
      const [title, ...text] = shown(note);
      say('', `${n + 1} of ${notes.length}: ${title}`, ...text);
      const said = await next();
      if (said === null) return;
      if (said.trim()) { add({ q: said.trim(), note: at(note.file) }); kept++; }
    }
  });
  if (!kept) { say('', 'No question was kept.'); return 1; }
  say('', `Kept: ${count(kept, 'question')} in ${at(ownFile())}. Only you can read that file, no pack takes it, and I ask them at every "arra friend".`);
  say(...ownLines((await askOwn())!));
  return 0;
}
