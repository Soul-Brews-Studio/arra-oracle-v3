/**
 * The folders an own arra reads. It looks at them each time it is asked something: a file that is new or changed is read, the note of a file that is gone is
 * put aside, everything else costs one look at its date. Nothing watches and nothing runs in between. The rows are written by `mineFolder`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readConfig, writeConfig } from '@/arra/state.ts';
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { db, sqlite } from '@/db/index.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { quietly } from './app.ts';
import { dropVectors } from './meaning.ts';
import { putAside } from './put-aside.ts';
import { TOLD } from './tell.ts';
import { walkNotes, type Walked } from './walk.ts';

export interface ReadFolder extends Omit<Walked, 'notes'> { folder: string; files: number; /** Read now, because of their date or their name. */ looked: number; fresh: number; gone: number; aside?: string; /** More than half of its files are not there: nothing was put aside. */ away?: number }
const SEEN = 'own_folders_read', SLACK = 2000;

export const folders = (): string[] => readConfig()?.folders ?? [];
const inside = (file: string, folder: string) => file === folder || file.startsWith(folder.endsWith('/') ? folder : `${folder}/`);

/** False: it lies in one that is read already. */
export function addFolder(folder: string): boolean {
  const config = readConfig()!, known = config.folders ?? [];
  if (known.some((one) => inside(folder, one))) return false;
  writeConfig({ ...config, folders: [...known, folder] });
  return true;
}

/** Where the names of a folder's rows begin. Two folders of one name: the second is named from one folder higher up. */
export function baseOf(folder: string, all = folders()): string {
  const taken = new Set(all.slice(0, Math.max(0, all.indexOf(folder))).map((one) => path.basename(baseOf(one, all))));
  let base = folder;
  while (taken.has(path.basename(base)) && path.dirname(base) !== base) base = path.dirname(base);
  return base;
}
export const nameOf = (base: string, file: string) => `mine/${path.basename(base)}/${path.relative(base, file).split(path.sep).join('/')}`;
/** The file a row of the search is from. */
export function fileOf(source: string): string | null {
  if (!source.startsWith('mine/')) return path.join(REPO_ROOT, source);
  for (const folder of folders()) { const base = baseOf(folder), file = path.join(base, source.slice(`mine/${path.basename(base)}/`.length)); if (nameOf(base, file) === source && inside(file, folder)) return file; }
  return null;
}

/** Who told it, when it is no note of a folder: the person (`remember`), or an agent (its tool `oracle_learn` writes there). */
export const toldBy = (file: string | null): 'you' | 'agent' | null => (!file ? null : inside(file, path.join(REPO_ROOT, TOLD)) ? 'you' : inside(file, path.join(REPO_ROOT, 'ψ', 'memory', 'learnings')) ? 'agent' : null);

const times = (): Record<string, number> => { const row = sqlite.query('SELECT value FROM settings WHERE key = ?').get(SEEN) as { value: string } | null; return row ? JSON.parse(row.value) as Record<string, number> : {}; };
const remember = (all: Record<string, number>) => sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3').run(SEEN, JSON.stringify(all), Date.now());

export interface Row { id: string; f: string; at: number }
/** The rows that were read from this folder. */
export function rowsOf(folder: string, all = folders()): Row[] {
  const start = `${nameOf(baseOf(folder, all), folder).replace(/\/$/, '')}/`;
  return sqlite.query("SELECT id, source_file AS f, indexed_at AS at FROM oracle_documents WHERE created_by = 'mine' AND source_file >= ?1 AND source_file < ?2").all(start, `${start.slice(0, -1)}0`) as Row[];
}
/** How many notes are known now: files, not pieces. */
export const notesKnown = (): number => (sqlite.query('SELECT count(DISTINCT source_file) AS n FROM oracle_documents').get() as { n: number }).n;
async function readOne(folder: string, all: string[], from: number): Promise<ReadFolder> {
  const base = baseOf(folder, all);
  const { notes, ...seen } = walkNotes(folder, new Set([...all.filter((one) => one !== folder && inside(one, folder)), ORACLE_DATA_DIR]));
  const rows = rowsOf(folder, all);
  const told = inside(REPO_ROOT, folder) || folder === REPO_ROOT ? new Map((sqlite.query("SELECT id, source_file AS f, indexed_at AS at FROM oracle_documents WHERE created_by = 'oracle_learn' AND substr(source_file, 1, 5) <> 'mine/'").all() as Row[]).map((row) => [path.join(REPO_ROOT, row.f), row])) : new Map<string, Row>();
  const known = new Set(rows.map((row) => row.f)), files: string[] = [], out: string[] = [];
  let toldThere = 0;
  for (const [file, changed] of notes) {
    const note = told.get(file);
    if (note && changed <= note.at + SLACK) { told.delete(file); toldThere++; continue; } // told, and nobody wrote in its file since
    if (!note && known.has(nameOf(base, file)) && changed <= from - SLACK) continue;
    files.push(file);
  }
  const there = new Set([...notes.keys()].map((file) => nameOf(base, file))), unseen = seen.closed.map((dir) => `${nameOf(base, dir)}/`); // a closed folder was not looked into: nothing is known to be gone there
  const gone = [...rows.filter((row) => !there.has(row.f) && !unseen.some((dir) => row.f.startsWith(dir))), ...[...told].filter(([file]) => !notes.has(file)).map(([, row]) => row)];
  const goneFiles = new Set(gone.map((row) => row.f)), away = goneFiles.size > 10 && goneFiles.size > (known.size + told.size) / 2 ? goneFiles.size : undefined;
  const edited = [...told].filter(([file]) => notes.has(file)).map(([, row]) => row);
  const aside = away || !gone.length ? undefined : putAside(gone.map((row) => row.id));
  out.push(...edited.map((row) => row.id), ...(away ? [] : gone.map((row) => row.id)));
  if (out.length) { removeDocuments({ sqlite, db }, out); await dropVectors(out); }
  const read = files.length ? await quietly(() => mineFolder({ dir: base, files })) : { scanned: 0, skipped: 0 };
  return { folder, files: new Set(rowsOf(folder, all).map((row) => row.f)).size + toldThere, looked: files.length, fresh: read.scanned - read.skipped, gone: away ? 0 : goneFiles.size, aside, away, ...seen };
}

/** `whole`: read every file, whatever its date. */
export async function readFolders(whole = false): Promise<ReadFolder[]> {
  const all = folders(), was = whole ? {} : times(), out: ReadFolder[] = [];
  for (const folder of all) {
    if (!fs.existsSync(folder)) { out.push({ folder, files: 0, looked: 0, fresh: 0, gone: 0, others: new Map(), clones: [], closed: [], away: -1 }); continue; } // a disk that is not connected
    const now = Date.now();
    out.push(await readOne(folder, all, was[folder] ?? 0));
    if (out.at(-1)!.looked || out.at(-1)!.gone || !was[folder]) remember({ ...times(), [folder]: now });
  }
  return out;
}
