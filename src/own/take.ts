/**
 * `arra <file>` with what `arra pack` made: the notes are laid down in `~/arra/from-<machine>/<folder>/`, in plain sight, and read like any folder.
 * Nothing is written over: a note that changed over there takes the place of the one that came before, which is put aside; one that was changed HERE
 * stays, and the other lies beside it. What came is written down in `.arra/came/`, before anything moves: a run that is stopped goes on when the
 * same line is typed again.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { NotTaken, openArrived, type Arrived } from './arrived.ts';
import { onOneLine } from './left-out.ts';
import { noRoom } from './no-room.ts';
import { sha } from './notes-file.ts';
import { asideDir } from './put-aside.ts';
import { count } from './say.ts';

export interface Taken {
  machine: string;
  folder: string;
  notes: number;
  /** Not here before. */
  fresh: number;
  same: number;
  /** Changed over there: the older ones are put aside. */
  changed: number; aside?: string;
  /** This file is older than the one that was taken last: these stay as they are here. */
  older: number;
  /** Changed here too: where the others lie, beside them. */
  beside: string[];
  /** Laid down under another name, because one that differs only in capital letters or accents has it. */
  renamed: string[];
  /** Came with an earlier file, and are not in this one. They stay. */
  missing: number;
  /** What stayed on the other machine. */
  leftOut: string[];
}

/** What came from one folder of one machine. */
interface Came {
  /** Where it lies, below `~/arra`. */
  place: string;
  /** When the newest file of it was packed. */
  last: string;
  /** Each note by its name over there: its name here when that is another one, and every text of it that came. */
  notes: Record<string, { as?: string; texts: string[] }>;
}

const listOf = (from: string) => path.join(ORACLE_DATA_DIR, 'came', `${from}.json`);
function readCame(from: string): Came | null {
  try { return JSON.parse(fs.readFileSync(listOf(from), 'utf8')) as Came; } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
/** The old list or the new one, never a half. */
function writeCame(from: string, came: Came): void {
  const place = listOf(from);
  fs.mkdirSync(path.dirname(place), { recursive: true });
  fs.writeFileSync(`${place}.new`, JSON.stringify(came));
  fs.renameSync(`${place}.new`, place);
}

/** `a/note.md` with `2` is `a/note (2).md`. */
const marked = (name: string, mark: string) => name.replace(/(\.[^./]+)?$/, ` (${mark})$1`);
/** Two names that are one on the disk of a Mac. */
const oneOnAMac = (name: string) => name.normalize('NFC').toLowerCase();
const nameFor = (text: string) => onOneLine(text).replace(/[/\\:?]+|^\.+/g, '-').trim() || 'notes';

/** Its place from before; else a new one that nobody has. */
function placeFor(machine: string, folder: string): string {
  const name = path.join(`from-${machine}`, nameFor(folder));
  for (let n = 1; ; n++) { const place = n > 1 ? `${name}-${n}` : name; if (!fs.existsSync(path.join(REPO_ROOT, place))) return place; }
}

interface Move { from: string; to: string }
/** What happens to each note. Nothing is moved yet. */
function plan({ list, waiting }: Arrived, came: Came, machine: string): { out: Taken; moves: Move[] } {
  const folder = path.join(REPO_ROOT, came.place), older = list.madeAt < came.last, moves: Move[] = [];
  const none = { fresh: 0, same: 0, changed: 0, older: 0, beside: [], renamed: [], missing: 0 };
  const out: Taken = { machine, folder, notes: list.notes.length, ...none, leftOut: list.leftOut };
  const taken = new Set(Object.entries(came.notes).map(([name, { as }]) => oneOnAMac(as ?? name)));
  const shaAt = (name: string) => { try { return sha(fs.readFileSync(path.join(folder, name))); } catch { return null; } };
  const lay = (name: string, as: string, text: string) => {
    const was = came.notes[name]?.texts ?? [];
    came.notes[name] = { ...(as !== name && { as }), texts: was.includes(text) ? was : [...was, text] };
    taken.add(oneOnAMac(as));
  };
  /** Beside a note that somebody wrote or changed here. */
  const beside = (name: string, text: string) => {
    let as = marked(name, `from ${machine}`);
    for (let n = 2; shaAt(as) !== null && shaAt(as) !== text; n++) as = marked(name, `from ${machine}, ${n}`);
    if (shaAt(as) === text) out.same++; else { out.beside.push(as); moves.push({ from: waiting.get(name)!, to: path.join(folder, as) }); }
    lay(name, as, text);
  };
  for (const { path: name, sha256: text } of list.notes) {
    const was = came.notes[name];
    let as = was?.as ?? name;
    if (!was) for (let n = 2; taken.has(oneOnAMac(as)); n++) as = marked(name, String(n));
    const here = shaAt(as), itsOwn = here !== null && (was?.texts.includes(here) ?? false);
    if (here === text) { out.same++; lay(name, as, text); continue; }
    if (here !== null && older) { out.older++; continue; }
    if (here !== null && !itsOwn) { beside(name, text); continue; }
    if (here === null) out.fresh++; else out.changed++;
    if (as !== name && !was) out.renamed.push(as);
    moves.push({ from: waiting.get(name)!, to: path.join(folder, as) });
    lay(name, as, text);
  }
  const now = new Set(list.notes.map((note) => note.path));
  out.missing = Object.entries(came.notes).filter(([name, { as }]) => !now.has(name) && fs.existsSync(path.join(folder, as ?? name))).length;
  return { out, moves };
}

/** The one that lies there goes to what was put aside today, beside others of its name. */
function putAway(file: string): void {
  const name = path.join(asideDir(), path.relative(REPO_ROOT, file));
  let place = name;
  for (let n = 2; fs.existsSync(place); n++) place = marked(name, String(n));
  fs.mkdirSync(path.dirname(place), { recursive: true });
  fs.renameSync(file, place);
}

export async function take(file: string): Promise<Taken> {
  const coming = path.join(ORACLE_DATA_DIR, 'coming');
  fs.rmSync(coming, { recursive: true, force: true }); // of a run that was stopped
  let laid = 0;
  try {
    fs.mkdirSync(coming, { recursive: true });
    const arrived = await openArrived(file, coming), { list } = arrived, machine = list.machine.replace(/[^a-z0-9-]+/gi, '-') || 'elsewhere';
    const came = readCame(list.from) ?? { place: placeFor(machine, list.folder), last: '', notes: {} }, { out, moves } = plan(arrived, came, machine);
    if (list.madeAt > came.last) came.last = list.madeAt;
    writeCame(list.from, came);
    for (const dir of new Set(moves.map(({ to }) => path.dirname(to)))) fs.mkdirSync(dir, { recursive: true });
    for (const { from, to } of moves) {
      if (fs.existsSync(to)) putAway(to);
      fs.renameSync(from, to);
      laid++;
    }
    return { ...out, ...(out.changed && { aside: path.join(asideDir(), came.place) }) };
  } catch (error) {
    if (!noRoom(error)) throw error;
    const why = 'There is no room on this disk for the notes in that file. Make some, then type it again.';
    throw new NotTaken(why, laid ? `${count(laid, 'note is', 'notes are')} laid down.` : undefined);
  } finally { fs.rmSync(coming, { recursive: true, force: true }); }
}
