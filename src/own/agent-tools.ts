/**
 * What an agent of the person can do with an own arra: four tools. (The long list of a server, with hubs, traces, tiers and plugins, is for whoever runs one.)
 *
 * A note is given whole, with its day and whose it is. The numbers of a search cannot tell a note that answers from one that is only near, above all in long
 * notes; an agent that reads them can, and with the days it can tell the newer fact from the older one. So it gets more notes than a person is shown, and is
 * told how sure the search is.
 */
import fs from 'node:fs';
import { sqlite } from '@/db/index.ts';
import { withoutExpansions } from '@/search/acronyms.ts';
import { ask, getJson, type Answer, type Found, type Hit } from './ask.ts';
import { dayOf } from './day-of-note.ts';
import { fileOf, toldBy } from './folders.ts';
import { forgetNote } from './forget.ts';
import { today } from './put-aside.ts';
import { at, count, typed } from './say.ts';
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

/** Picks up what is new in the folders, but never lets an answer wait for thousands of files. */
export async function look(): Promise<string> {
  const reading = inTurn(() => readWhatIsNew(), 0).catch((error) => {
    console.error('[own arra] a look at the folders failed:', error instanceof Error ? error.message : error);
    return null;
  });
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

async function shown(id: string, n: number): Promise<string | null> {
  const note = await noteOf(id).catch(() => null);
  if (!note) return null; // it went away between the search and now
  const file = fileOf(note.source_file);
  const head = `[${n}] ${when(dayOf(id, file))}, ${WHOSE[toldBy(file) ?? 'file']}: ${at(file ?? note.source_file)} (note ${id})`;
  return `${head}\n${withoutExpansions(note.content).trim()}`;
}

const HOW_SURE: Record<Answer['level'], string> = {
  sure: 'A note says it, most likely the first one:',
  unsure: 'I am not sure that one of these says it. They come nearest:',
  nothing: 'No note seems to say it. These come nearest and are perhaps about something else:',
};
const BY_WORDS = '\n(I searched by words only: a question in other words or in another language can miss. Try the words that would stand in the note.)';

async function askNotes(question: string, many: number): Promise<string> {
  const late = await look(), { level, by, notes } = await ask(question);
  if (by === 'empty') return `This memory is empty: nothing was told and no folder is read.${late}`;
  const first = notes.flatMap((note) => [note, note.before, note.newer]).filter((note): note is Found => !!note);
  const { results = [] } = await getJson<{ results?: Hit[] }>(`/api/search?limit=${many}&q=${encodeURIComponent(question)}`);
  const ids = [...new Set([...first, ...results].map((note) => note.id))].slice(0, many);
  const all = (await Promise.all(ids.map((id, n) => shown(id, n + 1)))).filter((one) => one !== null);
  if (!all.length) return `No note comes near.${late}`;
  return `${HOW_SURE[level]}\n\n${all.join('\n\n')}\n${by === 'meaning' ? '' : BY_WORDS}${late}`.trimEnd();
}

function textOf(given: Record<string, unknown>, name: string): string {
  const text = given[name];
  if (typeof text !== 'string' || !text.trim()) throw new Error(`\`${name}\` is missing.`);
  return text.trim();
}

/** The note an agent means, by the name that `ask` gave it. */
function noteFor(given: Record<string, unknown>): { id: string; file: string } {
  const id = textOf(given, 'note').replace(/^note\s+/, '');
  const row = sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string } | null, file = row && fileOf(row.f);
  if (!file) throw new Error(`I know no note ${id}. \`ask\` gives the names.`);
  return { id, file };
}

export const TOOLS: Record<string, Tool> = {
  ask: {
    description: 'Look something up in the user\'s own memory: what they told you or the terminal before, and the notes in their folders. Use it before you '
      + 'answer anything about the user\'s life, work, people, places, plans, dates, numbers or decisions, and before you say that you do not know. One '
      + 'question at a time, in the user\'s own words and language. Nothing fits? Ask once more in other words. It gives whole notes with their days; read '
      + 'them: a note that comes near is not always an answer, and of two that differ the newer one holds.',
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
      return `${again ? 'That was known already' : 'Kept'}: ${at(file)}${late}`;
    },
  },
  forget: {
    description: 'Take back one thing that was told, when the user says that it is wrong or should go. Only notes that somebody told, never a file of the '
      + 'user. It is put aside, not deleted, and the answer says how to bring it back.',
    needs: 'note',
    input: { note: { type: 'string', description: 'The name of the note as `ask` gives it, for example mine_9d4d64bb013f80dbc18afaa2' } },
    async does(given) {
      const { file } = noteFor(given), gone = await inTurn(() => forgetNote(file), 5000);
      if (!gone) throw new Error('Another window of arra is reading just now. Try again in a moment.');
      if (!gone.done?.aside) throw new Error(`That is a file of the user: ${at(file)}. When they change it or move it away, I follow.`);
      return `Put aside. It comes back with: mv -n ${typed(gone.done.aside)} ${typed(file)}`;
    },
  },
  read: {
    description: 'The whole file a note is from. `ask` gives long notes in pieces of up to 800 letters; use this when the answer goes on beyond the piece.',
    needs: 'note',
    reads: true,
    input: { note: { type: 'string', description: 'The name of the note as `ask` gives it' } },
    async does(given) {
      const { id, file } = noteFor(given);
      let all: string;
      try { all = fs.readFileSync(file, 'utf8'); } catch { return `Its file is not there now. What I know of it:\n\n${(await noteOf(id)).content}`; }
      const more = all.length > LONG ? `\n\n(${count(all.length - LONG, 'letter')} more in the file)` : '';
      return `${at(file)}, ${when(dayOf(id, file))}\n\n${all.slice(0, LONG)}${more}`;
    },
  },
};
