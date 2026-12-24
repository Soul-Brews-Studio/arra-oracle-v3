/** What a person reads when folders are read: how many notes, what was left out and why, what is new or gone since, and how the search goes. */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { privateOwnersOf } from '@/middleware/private-ground.ts';
import { forget } from './forget.ts';
import { addFolder, asOnDisk, inside, notesKnown, partOf, realOf, type ReadFolder } from './folders.ts';
import { onOneLine, type LeftOut } from './left-out.ts';
import { seenIn } from './looks.ts';
import { embedderAnswers, notLongerThan } from './meaning.ts';
import { noRoom } from './no-room.ts';
import { at, count, faint, say, typed } from './say.ts';
import { inTurn, whatIsNew, type HowToLook, type News } from './up-to-date.ts';
import { refusedNow } from './vectors.ts';
import { walkNotes } from './walk.ts';

const BY_WORDS = `I search by words only: ask with words that stand in the note.
   (With Ollama and \`ollama pull embeddinggemma\` I would understand other words and languages too.)`;
/** `away`: the embedder does not answer now. `waiting`: so many notes have no vector yet. `refused`: so many have a part that it answers with an error. */
export interface Searching { away?: boolean; waiting?: number; refused?: number }
export function howISearch(model?: string, { away = false, waiting = 0, refused = 0 }: Searching = {}): string {
  if (!model) return BY_WORDS;
  const wait = `${count(waiting, 'note')} still ${waiting === 1 ? 'waits' : 'wait'} for it`;
  const later = `When it does again, I use it${waiting ? `; ${wait}` : ''}.`;
  if (away) return `I search by words only now: the model for the meaning (${model}, on this machine) does not answer. ${later}`;
  const partly = `${count(refused, 'note')} ${refused === 1 ? 'has' : 'have'} a part it cannot take: that I find by its words only.`;
  const those = [waiting ? `${wait}: those I find by their words only.` : '', refused ? partly : ''].filter(Boolean);
  return [`I search by words and by meaning (${model}, on this machine).`, ...those].join('\n   ');
}

/** How far a long reading is, on one line that is written over. For a terminal only. */
function progress(): { show: (line: string) => void; end: () => void } {
  let shown = false;
  const write = (text: string) => {
    if (!process.stdout.isTTY) return;
    process.stdout.write(`\r${text}\x1b[K`);
    shown = text !== '';
  };
  return { show: write, end: () => { if (shown) write(''); } };
}

const OTHER = 'Another window of arra reads just now';
/** Waits for another window of arra that changes what is known, however long, and says so. */
export async function whenFree<T>(work: () => Promise<T>): Promise<T> {
  const soon = await inTurn(work, 1500);
  if (soon) return soon.done;
  say(faint(`(${OTHER}. I go on when it is done.)`));
  return (await inTurn(work, Infinity))!.done;
}

function movedIn({ moved, movedOne }: ReadFolder): string {
  if (!movedOne) return '';
  const one = `${at(movedOne.from)} is ${at(movedOne.to)} now`;
  return moved === 1 ? one : `${count(moved, 'note')} moved, like ${one}`;
}
/** What happened in a folder since the last look, in one line or two; none when nothing did. */
function happened(one: ReadFolder): string[] {
  const where = at(one.folder), moved = movedIn(one);
  if (one.away === -1) {
    const why = fs.existsSync(one.folder) ? `I may not open ${where} now` : `${where} is not there now`;
    const now = one.files ? `${why}; I still know its notes.` : `${why}. To leave it out: arra forget ${typed(one.folder)}`;
    return moved ? [moved, now] : [now];
  }
  if (one.away) return [`${count(one.away, 'file')} of ${where} are gone, more than half: I keep their notes. To let them go: arra again`];
  const fresh = one.fresh ? `${count(one.fresh, 'new or changed note')} in ${where}` : '';
  const gone = one.gone ? `${count(one.gone, 'file')} ${one.gone === 1 ? 'is' : 'are'} gone from ${where}` : '';
  const kept = gone && one.aside ? `, the words kept in ${at(path.dirname(one.aside))}` : '';
  return [[fresh, moved, gone + kept].filter(Boolean).join('; ')].filter(Boolean);
}
/** The same, and what is not read there and was not left out before. A new file that is empty is no news. */
const newsOf = (one: ReadFolder): string[] =>
  [...happened(one), ...one.news.lines(one.folder, ['empty']).map((line) => `Not read in ${at(one.folder)}: ${line}`)];

/** `busy`: another window is at it. `full`: there is no room on the disk. Both are said here. `tellAll`: the folder whose news the caller says itself. */
async function look(how: HowToLook, must: boolean, meanwhile: string, tellAll?: string): Promise<News | 'busy' | 'full'> {
  notLongerThan();
  const { show, end } = progress(), work = () => whatIsNew({ ...how, show });
  let news: News | undefined;
  try { news = must ? await whenFree(work) : (await inTurn(work, 1500))?.done; } catch (error) {
    if (!noRoom(error)) throw error;
    end();
    say('There is no room left on this disk, so I could not read all that is new. Your files are as they were. Make some room, then type: arra');
    return 'full';
  }
  end();
  if (!news) { say(faint(`(${OTHER}: ${meanwhile}.)`)); return 'busy'; }
  for (const one of news.folders) if (one.folder !== tellAll) for (const line of newsOf(one)) say(faint(`(${onOneLine(line)})`));
  if (news.lost) say(faint(`(What I knew of the meaning of ${count(news.lost, 'note')} was lost or damaged. I find it anew.)`));
  return news;
}

/** ms that a question may spend on the vectors of what is new. With the patience for the question itself (meaning.ts) that is about 1.5 s. */
const SLICE = 500;
/**
 * Looks at the folders, reads what is new, and says so in one line for each folder where something happened. `must`: everything is looked at and every
 * vector written, also when another window is at it for long; else null then, and `meanwhile` is said.
 */
export async function bringUpToDate(tellAll?: string, must = false, meanwhile = 'what it has not read yet is missing here'): Promise<ReadFolder[] | null> {
  const news = await look(must ? { thorough: true } : { within: SLICE }, must, meanwhile, tellAll);
  if (typeof news === 'string') return null;
  const { found, model, meaning: { waiting, failed } } = news;
  if (found) say(faint(`(There is a model for the meaning on this machine now, ${model}: I understand other words too from here on.)`));
  const it = waiting === 1 ? ['it', 'its'] : ['them', 'their'];
  if (!must && waiting && !failed) say(faint(`(${count(waiting, 'note')} I find by the words only, so far. To read ${it[0]} for ${it[1]} meaning now: arra)`));
  return news.folders;
}

const howItGoes = async ({ model, meaning }: News) =>
  howISearch(model, { away: !!model && !await embedderAnswers(), waiting: meaning.waiting, refused: refusedNow() });
/** Everything is read and gets its vector, whatever time it takes. Null: there was no room for it, and that is said. */
export async function readNow(tellAll: string): Promise<{ folders: ReadFolder[]; searching: string } | null> {
  const news = await look({ thorough: true }, true, '', tellAll);
  return typeof news === 'string' ? null : { folders: news.folders, searching: await howItGoes(news) };
}

/** Files there that a person may expect to be read. */
const unread = ({ left }: ReadFolder) => (['big', 'no text', 'shut', 'closed'] as const).reduce((sum, why) => sum + left.count(why), 0);
const all = (folders: ReadFolder[]) => folders.reduce((sum, one) => sum + one.files, 0);

export async function stateCommand(): Promise<number> {
  const news = await look({ thorough: true }, false, 'this is what I know so far');
  if (typeof news === 'string') { say(`So far I know ${count(notesKnown(), 'note')}.`); return news === 'full' ? 1 : 0; }
  const own = news.folders.filter((one) => one.folder !== REPO_ROOT), told = all(news.folders.filter((one) => one.folder === REPO_ROOT));
  const places = [...own.map((one) => `${count(one.files, 'note')} in ${at(one.folder)}`), `${told.toLocaleString('en-US')} here in ${at(REPO_ROOT)}`];
  say(`I know ${count(all(news.folders), 'note')}: ${places.join(', ')}.`);
  for (const one of own.filter(unread)) {
    say(`   ${count(unread(one), 'file or folder', 'files or folders')} in ${at(one.folder)} I do not read. Which, and why: arra ${typed(one.folder)}`);
  }
  say(await howItGoes(news));
  return 0;
}

function sayLeft(left: LeftOut | undefined, folder: string): void {
  const lines = left?.lines(folder) ?? [];
  if (lines.length) say('Not read:', ...lines.map((line) => `   ${line}`));
}
/** What was read in the folder that somebody named, and one line for each thing that was not. */
function sayRead(one: ReadFolder, fresh: boolean): void {
  const { folder } = one, where = at(folder), notes = count(one.files, 'note'), since = fresh ? [] : happened(one);
  const guessed = one.guessed.map((file) => onOneLine(path.relative(folder, file)));
  if (!one.files) say(`There is no note in ${where} yet. What you put there I read.`);
  else say(fresh ? `Read ${where}: ${notes}.` : `Read again ${where}: ${notes}${since.length ? '.' : ', nothing new.'}`, ...since.map((line) => `   ${line}`));
  sayLeft(one.left, folder);
  if (guessed.length === 1) say(`${guessed[0]} does not say in which alphabet it is written: I guessed.`);
  if (guessed.length > 1) say(`${guessed.length} files do not say in which alphabet they are written, like ${guessed[0]}: I guessed.`);
}

/** A folder that is read as a part of another one: how many notes are in it, and what is not read there. */
function sayPart(folder: string, whole: ReadFolder): void {
  const here = path.relative(realOf(whole.folder), realOf(folder)), seen = seenIn(whole.folder), { left } = walkNotes(folder);
  const names = [...seen?.files.keys() ?? []].filter((name) => (!here || inside(name, here)) && !seen!.left.has(name));
  for (const [place, why] of whole.left.files) if (inside(place, folder)) left.add(why, place);
  say(`${at(folder)} is read already, as a part of ${at(whole.folder)}: ${count(names.length, 'note')}.`);
  sayLeft(left, folder);
}

/** Why a folder is not read at all. */
function refusal(folder: string): string | null {
  const real = realOf(folder), [, arra] = /^(.*\/\.arra)(?:\/|$)/.exec(real) ?? [];
  if (real === path.parse(real).root) return 'That is the whole disk, with every program on it. Name a folder of notes, or your home: arra ~';
  const others = /\/ψ\/tenants(?:\/|$)/.test(real) || privateOwnersOf(real).length > 0;
  if (others) return `${at(folder)} belongs to another space. Its notes stay there: nothing was read.`;
  if (arra && fs.existsSync(path.join(arra, 'arra.json'))) return `In ${at(arra)} an arra keeps its index. Notes do not lie there: nothing was read.`;
  return null;
}

export async function readCommand(named: string): Promise<number> {
  const folder = asOnDisk(named), where = at(folder), refused = refusal(folder);
  if (refused) { say(refused); return 1; }
  const whole = partOf(folder), fresh = addFolder(folder), read = await readNow(folder), one = read?.folders.find((each) => each.folder === (whole ?? folder));
  if (!read) return 1;
  if (!one || one.away === -1) {
    if (fresh) await whenFree(() => forget(folder)); // or it would be said again at every question
    say(`I may not open ${where}. Nothing was read.`);
    if (one?.left.count('closed')) sayLeft(one.left, folder);
    return 1;
  }
  if (one.folder === folder) sayRead(one, fresh); else sayPart(folder, one);
  say(read.searching);
  return 0;
}
