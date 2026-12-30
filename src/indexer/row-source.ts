/**
 * Which file is a row of, and can the row show where it comes from? A run names a file from the folder it read (`source_file`), and the folder of a project
 * it read is in a column (`project`). A note learned for a project has that too, and a page there may have the name of one in the notes folder: the words
 * decide (`fileReader`).
 *
 * A row made by an index run shows where it comes from, without the private note whose words it has, when its own file is there and is not the note's; or a hub
 * still brings the page; or the file is still in the folder it was mined from (`sourceReader`). Else nobody can say that the words are public, and the row is
 * not certain (private-note-copies.ts).
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { readConfig, readHubs } from '../arra/state.ts';
import { ORACLE_DATA_DIR, REPO_ROOT } from '../config.ts';
import { groundReader } from '../middleware/private-ground.ts';
import { isPrivateSpace } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { withoutExpansions } from '../search/acronyms.ts';
import { mayOpen, realPlace } from '../util/state-file.ts';
import { idInFile } from './file-evidence.ts';
import { isBaseOf, isPartOf } from './index-copy.ts';
import { readHead } from './note-head.ts';
import { byCallers, storedText } from './note-words.ts';
import { pagesIn } from './project-pages.ts';
import { sameWords, squeezed } from './same-words.ts';

const MINED = 'mine_folders';
export type Roots = Array<string | null | undefined>;

/** Copies of other vaults, one folder per project, which the vault ingest reads (routes/indexer/vaults.ts). */
export const VAULT_COPIES = path.resolve(ORACLE_DATA_DIR, 'all-vaults');
/** Where the folders of projects lie, each at its `github.com/<owner>/<repo>`: there and, as for a read by path, below the ghq root. A copied data folder (`--data-dir`) has its copies beside its notes, and what is outside is not looked at. */
export const projectPlaces = (root: string): string[] => (realOf(root) === realOf(REPO_ROOT) ? [VAULT_COPIES, ...process.env.GHQ_ROOT ? [path.resolve(process.env.GHQ_ROOT)] : []] : [path.resolve(root, 'all-vaults')]);

/** A mined row says `mine/<name of the folder>/…`, so the folder itself is written down. */
export function noteMinedFolder(sqlite: Database, root: string): void {
  const known = minedFolders(sqlite);
  if (known.includes(root)) return;
  sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3').run(MINED, JSON.stringify([...known, root]), Date.now());
}
function minedFolders(sqlite: Database): string[] {
  const row = sqlite.query('SELECT value FROM settings WHERE key = ?').get(MINED) as { value: string } | null;
  try { const list: unknown = JSON.parse(row?.value ?? '[]'); return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []; } catch { return []; }
}

/** Where the file of a mined row may lie: in each folder of the name it has. */
const minedIn = (folders: string[], name: string): string[] => { const at = /^mine\/([^/]+)\/(.+)$/.exec(name); return at ? folders.filter((dir) => path.basename(dir) === at[1]).map((dir) => path.join(dir, at[2]!)) : []; };

const saysPrivate = (file: string): boolean => { const head = readHead(file); return !!head && (head.private === 'yes' || head.spaces.some((space) => isPrivateSpace(space))); };
const present = (file: string) => { try { return fs.statSync(file).isFile() && mayOpen(file); } catch { return false; } };
export const realOf = (file: string): string => { try { return realPlace(file); } catch { return file; } };

export interface RowOfFile { id: string; source_file: string; tenant_id?: string | null; project?: string | null; /** Of a row an index run is about to store: its words, and the file it has them from. */ text?: string; file?: string }
/** `at`: its real place. `near`: that is where the row's name says, in the notes root or the vault, not in the folder of a project. `sure`: it has the row's words, or there is nothing but the file near. `only`: no other one is there. */
export interface FileOfRow { at: string; near: boolean; sure: boolean; only: boolean }

/** The files a row may be made of, of those that are there: below a root, or below the folder of its project there. */
export const filesOfRow = (row: RowOfFile, roots: Roots): string[] => (row.file ? [row.file]
  : [...new Set([...row.project ? [path.join(row.project, row.source_file)] : [], row.source_file].flatMap((name) => roots.flatMap((root) => (root ? [path.resolve(root, name)] : []))))].filter(present));

/** `roots`: the notes root, the vault, what else is read. `projects`: where the folders of projects lie. */
export function fileReader(sqlite: Database, roots: Roots, projects: string[]) {
  const texts = new Map<string, string>(), known = new Map<string, FileOfRow | null>(), pages = pagesIn(projects), groundOf = groundReader(projects);
  let folders: string[] | null = null;
  const textIn = (file: string): string => {
    if (!texts.has(file)) { let text = ''; try { text = squeezed(withoutExpansions(fs.readFileSync(file, 'utf-8'))); } catch { /* gone since */ } texts.set(file, text); }
    return texts.get(file)!;
  };
  const has = (file: string, row: RowOfFile) => sameWords(row.text ?? storedText(sqlite, row.id) ?? '', [textIn(file)]) === 'all';
  const isNear = (at: string, row: RowOfFile) => roots.some((root) => root && realOf(path.resolve(root, row.source_file)) === at);
  const { isChanged } = byCallers(sqlite), noteOf = sqlite.query('SELECT rowid AS at, tenant_id AS space FROM oracle_documents WHERE id = ?'), said = new Map<string, { id: string; /** Null: no row has the id, or none any more. */ at: number | null } | null>();
  const stored = (id: string) => noteOf.get(id) as { at: number; space: string | null } | null;
  /** The note whose id is in the head of a file. Not one of a private space: its row says so, or, without a row, that head. */
  const openNote = (file: string) => {
    if (!said.has(file)) { const id = idInFile(file), note = id ? stored(id) : null, isOpen = note ? !isPrivateSpace(canonicalSpaceId(note.space ?? 'default')) : !saysPrivate(file); said.set(file, id && isOpen ? { id, at: note?.at ?? null } : null); }
    return said.get(file)!;
  };
  /**
   * The learn tools write a file in the notes folder for anybody, under a name and an id he chooses, with the id in its head. A run gives the rows of a learning that id. So such a file is not the
   * one of a row that was there before that note, nor of a project's row with another id, nor, when no row has that id any more, of any row that has not got its own from it, whatever words it has.
   */
  const isAnothers = (file: string, row: RowOfFile): boolean => {
    const note = !row.file && isNear(realOf(file), row) ? openNote(file) : null;
    if (!note || (note.at !== null && note.at > (stored(row.id)?.at ?? Infinity))) return note !== null;
    if (note.at === null && !isBaseOf(note.id, row.source_file)) return true;
    return (!!row.project || note.at === null) && ![row.id, row.id.slice(row.id.indexOf(':') + 1)].some((one) => one === note.id || isPartOf(one, note.id));
  };
  /** The private space whose project a page below one of the places is of. */
  const ownerOf = (file: string): string | undefined => { const place = projects.find((one) => file.startsWith(one + path.sep)); return place && groundOf(path.relative(place, file)); };
  /** It is one of another space's project: a private space may keep a copy of anybody's page there, so one of everybody's counts before it. */
  const isTheirs = (file: string, row: RowOfFile): boolean => { const owner = ownerOf(file); return !!owner && owner !== canonicalSpaceId(row.tenant_id ?? 'default'); };
  const filesOf = (row: RowOfFile): string[] => {
    const files = filesOfRow(row, [...roots, ...projects]).filter((file) => !isAnothers(file, row)), isIts = (file: string) => !isTheirs(file, row) && has(file, row);
    if (!row.project || files.some(isIts)) return files;
    return [...files, ...pages(row.source_file).filter(isIts)]; // the project it names may not be the folder its page lies in
  };
  const find = (row: RowOfFile): FileOfRow | null => {
    const files = filesOf(row), only = files.length === 1;
    if (!files.length || (only && isNear(realOf(files[0]!), row))) return files.length ? { at: realOf(files[0]!), near: true, sure: true, only } : null;
    const having = isChanged(row.id) ? [] : files.filter((file) => has(file, row)); // words a caller gave it say nothing of its file
    const its = having.find((file) => !isTheirs(file, row)) ?? having[0], at = realOf(its ?? files[0]!);
    return { at, near: isNear(at, row), sure: its !== undefined, only };
  };
  const fileOf = (row: RowOfFile): FileOfRow | null => {
    if (row.file) return { at: realOf(row.file), near: isNear(realOf(row.file), row), sure: true, only: true };
    if (!known.has(row.id)) known.set(row.id, find(row));
    return known.get(row.id)!;
  };
  return {
    textIn, has, filesOf, isAnothers, pages, ownerOf, isTheirs,
    /** The file that has the row's words, a page in the folder of its project first; when none has, that page may be edited since. Null: no file is there. */
    fileOf,
    /** The file of a mined row, in the folder it was mined from. */
    minedOf: (row: RowOfFile): string | null => { const files = minedIn(row.source_file.startsWith('mine/') ? folders ??= minedFolders(sqlite) : [], row.source_file).filter(present); return files.find((file) => has(file, row)) ?? files[0] ?? null; },
    /** Is the row of a page in the folder of its project, which only has the name of a file in the notes root? `maybe`: the page is there, and has other words by now. A private space's row is of its note, for whatever project that was learned. */
    elsewhere: (row: RowOfFile): 'sure' | 'maybe' | null => { const its = row.project && !isPrivateSpace(canonicalSpaceId(row.tenant_id ?? 'default')) ? fileOf(row) : null; return !its || its.near ? null : its.sure ? 'sure' : 'maybe'; },
  };
}

/** `files`: those the row may be made of. `isNote`: is this file the private note itself? */
export function sourceReader(sqlite: Database): (row: { id: string; source_file: string }, files: string[], isNote: (file: string) => boolean) => boolean {
  let known: { vaults: Map<string, string>; hubs: Set<string>; mined: string[] } | null = null;
  const load = () => known ??= { vaults: new Map((readConfig()?.vaults ?? []).map(({ name, path: at }) => [name, at])), hubs: new Set(readHubs().map(({ name }) => name)), mined: minedFolders(sqlite) };
  const gone = sqlite.query('SELECT superseded_by AS "by" FROM oracle_documents WHERE id = ?');
  return (row, files, isNote) => {
    const own = (file: string) => present(file) && !isNote(file);
    const hub = /^hub:([^/]+)\/(.+)$/.exec(row.source_file);
    if (hub) {
      const vault = load().vaults.get(hub[1]!);
      if (vault) return own(path.join(vault, hub[2]!));
      return load().hubs.has(hub[1]!) && (gone.get(row.id) as { by: string | null } | null)?.by !== '_vault_removed'; // a page that left the hub is marked by the sync
    }
    if (row.source_file.startsWith('mine/')) return minedIn(load().mined, row.source_file).some(own);
    return files.some(own);
  };
}
