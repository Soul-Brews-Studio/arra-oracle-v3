/**
 * What an agent of the person can do with an own arra: four tools. (The long list of a server, with hubs, traces, tiers and plugins, is for whoever runs one.)
 *
 * A note is given whole, with its day, whose it is and its file, which is its name for the other tools. The numbers of a search cannot tell a note that
 * answers from one that is only near, above all in long notes; an agent that reads them can, and with the days it can tell the newer fact from the older one.
 * So it gets more notes than a person is shown, and is asked to read them all: "no note says it" was wrong for 2 of 51 told things, "a note says it" once
 * for a thing that nobody had told.
 */
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { withoutExpansions } from '@/search/acronyms.ts';
import { ask, getJson, type Answer, type Found, type Hit } from './ask.ts';
import { dayOf } from './day-of-note.ts';
import { baseOf, fileOf, folders, nameOf, toldBy } from './folders.ts';
import { forgetNote } from './forget.ts';
import { NO_KEY, NO_KEY_NAME, placeShown, withoutKeys } from './keys.ts';
import { today } from './put-aside.ts';
import { readNote } from './read-note.ts';
import { at, count, placeOf, typed } from './say.ts';
import { around, firstWords } from './search.ts';
import { tell } from './tell.ts';
import { inTurn, readWhatIsNew } from './up-to-date.ts';

export interface Tool {
  description: string;
  input: Record<string, { type: string; description: string }>;
  /** The one that must be given. */
  needs: string;
  /** Changes nothing. */
  reads?: true;
  does: (given: Record<string, unknown>) => Promise<string>;
}

/** Notes for one question, and letters of a whole file. */
const MANY = 6, MOST = 15, LONG = 20_000;

let looks = 0;
/** Files are being read still, also when an answer went out without them. */
export const isReading = (): boolean => looks > 0;

/** Picks up what is new in the folders, but never lets an answer wait for thousands of files. */
export async function look(): Promise<string> {
  looks++;
  const reading = inTurn(() => readWhatIsNew(), 0).catch((error) => {
    console.error('[own arra] a look at the folders failed:', error instanceof Error ? error.message : error);
    return null;
  }).finally(() => { looks--; });
  const done = await Promise.race([reading, Bun.sleep(3000).then(() => null)]);
  return done ? '' : '\n(New files are being read just now: what is in them can be missing here. Ask again in a moment.)';
}

/** The day itself, and the clock where it is known: an agent goes on reading this tomorrow. */
function when(ms: number): string {
  const day = new Date(ms), clock = [day.getHours(), day.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  return ms === new Date(day).setHours(0, 0, 0, 0) ? today(day) : `${today(day)} at ${clock}`;
}

const WHOSE = { you: 'the user told me', agent: 'an agent wrote it down', file: 'from a file of the user' };
interface Note { content: string; source_file: string }
const noteOf = (id: string) => getJson<Note>(`/api/doc/${encodeURIComponent(id)}`);
/** `beside`: "older than [1], perhaps about the same thing". */
interface Shown { id: string; beside?: string }

const shownOf = (source: string, file: string) => placeShown(file, () => firstWords(source));

async function shown({ id, beside }: Shown, n: number): Promise<string | null> {
  const note = await noteOf(id).catch(() => null);
  if (!note) return null; // it went away between the search and now
  const words = withoutExpansions(note.content), file = fileOf(note.source_file), whose = [beside, WHOSE[toldBy(file) ?? 'file']].filter(Boolean).join(', ');
  return `[${n}] ${when(dayOf(id, file))}, ${whose}: ${file ? shownOf(note.source_file, file) : note.source_file}\n${withoutKeys(words, ...around(id, words)).trim()}`;
}

/** The notes a person would be shown, with the older or newer one beside each, then what else the search found. */
async function notesFor(question: string, notes: Found[], many: number): Promise<Shown[]> {
  const { results = [] } = await getJson<{ results?: Hit[] }>(`/api/search?limit=${many}&q=${encodeURIComponent(question)}`), all: Shown[] = [];
  const add = (id: string, beside?: string) => { if (!all.some((one) => one.id === id)) all.push({ id, beside }); };
  for (const note of notes) {
    add(note.id);
    const n = all.findIndex((one) => one.id === note.id) + 1;
    if (note.before) add(note.before.id, `older than [${n}] and perhaps about the same thing`);
    if (note.newer) add(note.newer.id, `newer than [${n}] and perhaps about the same thing`);
  }
  for (const { id } of results) add(id);
  return all.slice(0, many);
}

const HOW_SURE: Record<Answer['level'], string> = {
  sure: 'The likeliest first:',
  unsure: 'The nearest first. One of them may say it, and not always the first:',
  nothing: 'None of these looks as if it says it. Read them all the same, now and then one does in other words:',
};
const BY_WORDS = '\n(I searched by words only: a question in other words or in another language can miss. Try the words that would stand in the note.)';

async function askNotes(question: string, many: number): Promise<string> {
  const late = await look(), { level, by, notes } = await ask(question);
  if (by === 'empty') return `This memory is empty: nothing was told and no folder is read.${late}`;
  const all = (await Promise.all((await notesFor(question, notes, many)).map((one, n) => shown(one, n + 1)))).filter((one) => one !== null);
  if (!all.length) return `No note comes near.${late}`;
  return `${HOW_SURE[level]}\n\n${all.join('\n\n')}\n${by === 'meaning' ? '' : BY_WORDS}${late}`.trimEnd();
}

function textOf(given: Record<string, unknown>, name: string): string {
  const text = given[name];
  if (typeof text !== 'string' || !text.trim()) throw new Error(`\`${name}\` is missing.`);
  return text.trim();
}

/** The note an agent means, by the file that `ask` named. Only a file whose words are in this memory: nothing else is read or taken away. */
function fileFor(given: Record<string, unknown>): { file: string; shown: string } {
  const named = textOf(given, 'file'), place = placeOf(named), plain = (name: string) => name.normalize('NFC');
  const names = new Set([path.relative(REPO_ROOT, place), ...folders().map((folder) => nameOf(baseOf(folder), place))].map(plain));
  const all = (sqlite.query('SELECT DISTINCT source_file AS f FROM oracle_documents').all() as Array<{ f: string }>).map(({ f }) => f);
  const source = all.find((f) => names.has(plain(f))) ?? (path.basename(place).includes(NO_KEY_NAME) ? shownAs(place, names, all) : undefined);
  const file = source && fileOf(source);
  if (!file) throw new Error(`I know no note ${named}. \`ask\` names the file of each.`);
  return { file, shown: shownOf(source, file) };
}

/** The note whose file has another name than the one that was shown, because a key is in it. */
function shownAs(place: string, names: Set<string>, all: string[]): string | undefined {
  const dirs = new Set([...names].map((name) => path.dirname(name))), beside = all.filter((f) => dirs.has(path.dirname(f).normalize('NFC')));
  const like = beside.filter((f) => { const file = fileOf(f); return file !== null && shownOf(f, file).normalize('NFC') === at(place).normalize('NFC'); });
  if (new Set(like.map(fileOf)).size > 1) throw new Error(`${like.length} notes are named like that but for a key. The user can open them there.`);
  return like[0];
}

export const TOOLS: Record<string, Tool> = {
  ask: {
    description: 'Look something up in the user\'s own memory: what they told you or the terminal before, and the notes in their folders. Use it before you '
      + 'answer anything about the user\'s life, work, people, places, plans, dates, numbers or decisions, and before you say that you do not know. One '
      + 'question at a time, in the user\'s own words and language. Nothing fits? Ask once more in other words. It gives whole notes with their days; read '
      + 'them: a note that comes near is not always an answer, and of two that differ the newer one holds. Where it says '
      + `${NO_KEY}, the user finds the key in that file: say which one it is.`,
    needs: 'question',
    reads: true,
    input: {
      question: { type: 'string', description: 'What to look up, as the user would ask it' },
      many: { type: 'number', description: `How many notes, ${MANY} when left out, at most ${MOST}` },
    },
    does: (given) => askNotes(textOf(given, 'question'), Math.min(MOST, Math.max(1, Math.trunc(Number(given.many) || MANY)))),
  },
  remember: {
    description: 'Keep one thing for the user: a fact, a wish, a decision, a date they tell you or ask you to remember. One thing for each call, in their own '
      + 'words and language, so that it can be understood in a year: names and places written out, and the day itself instead of "tomorrow". When a fact '
      + 'changed, say what is so now ("The dentist is on Friday now, no longer Tuesday"): the older note stays, and the newer one stands before it.',
    needs: 'text',
    input: { text: { type: 'string', description: 'The thing to keep, one or two sentences' } },
    async does(given) {
      const { file, again } = tell(textOf(given, 'text'), 'agent'), late = await look();
      return `${again ? 'That was known already' : 'Kept'}: ${placeShown(file)}${late}`;
    },
  },
  forget: {
    description: 'Take back one thing that was told, when the user says that it is wrong or should go. Only notes that somebody told, never a file of the '
      + 'user. It is put aside, not deleted, and the answer says how to bring it back.',
    needs: 'file',
    input: { file: { type: 'string', description: 'The file of the note as `ask` names it, like ~/arra/told/2026-03-02_the-wifi-at-the-beach-house.md' } },
    async does(given) {
      const { file, shown } = fileFor(given), gone = await inTurn(() => forgetNote(file), 5000);
      if (!gone) throw new Error('Another window of arra is reading just now. Try again in a moment.');
      if (!gone.done?.aside) throw new Error(`That is a file of the user: ${shown}. When they change it or move it away, I follow.`);
      if (shown !== at(file)) return `Put aside, into ${at(path.dirname(gone.done.aside))}. A key is in its name: the user can move it back from there.`;
      return `Put aside. It comes back with: mv -n ${typed(gone.done.aside)} ${typed(file)}`;
    },
  },
  read: {
    description: 'The whole file a note is from. `ask` gives long notes in pieces of up to 800 letters; use this when the answer goes on beyond the piece.',
    needs: 'file',
    reads: true,
    input: { file: { type: 'string', description: 'The file of the note as `ask` names it' } },
    async does(given) {
      const { file, shown } = fileFor(given), words = readNote(file);
      if ('why' in words) return `${shown} is not there now, or has no words in it. What \`ask\` gave is all that I know of it.`;
      const all = withoutKeys(words.text); // before it is cut
      const more = all.length > LONG ? `\n\n(${count(all.length - LONG, 'letter')} more in the file)` : '';
      return `${shown}\n\n${all.slice(0, LONG)}${more}`;
    },
  },
};
