/**
 * `notes give-back`: a person looked into ONE file that nothing proves any more, and says it is the default space's own. It writes an
 * entry to the settings row GIVEN_BACK_KEY and drops the list of closed notes, in one transaction; no note's row and no file changes.
 * `undo` marks the entry, it is never deleted. Every reason to refuse is asked again at every read (closed-notes.ts).
 * A page that is closed for its words is not given back: its owner changes the words, and the refusal says so.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { dropClosedList } from '@/indexer/closed-notes.ts';
import { namedByPrivateTools } from '@/indexer/first-indexed.ts';
import { GIVEN_BACK_KEY, readGivenBack, toolsMark, type GivenBack } from '@/indexer/given-back.ts';
import { fileReader, projectPlaces, realOf, type RowOfFile } from '@/indexer/row-source.ts';
import { groundReader } from '@/middleware/private-ground.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';
import { ROW, writers, type Row } from './evidence.ts';
import { hasPrivateWords, placeOf } from './given-now.ts';
import { planMove } from './private-files.ts';
import { tracesNaming } from './traces.ts';

export interface GiveBack { root: string; vaultRoot?: string | null; file: string; by: string; undo?: boolean; apply?: boolean; now?: number }
export class Refused extends Error {}

const TAKE_OUT = 'Take the lines of that note out of it and index it again: what is read then is open. Or learn the text anew (oracle_learn). What was stored of it before stays closed.';

/** Is it a page in the folder of a project, by its place or by the name its rows have? */
function isOfProject(sqlite: Database, { root, vaultRoot, file }: GiveBack): boolean {
  const places = projectPlaces(root);
  if (path.isAbsolute(file)) return fs.existsSync(file) && places.some((dir) => realOf(file).startsWith(realOf(dir) + path.sep));
  const { fileOf } = fileReader(sqlite, [root, vaultRoot], places);
  return (sqlite.query('SELECT id, source_file, tenant_id, project FROM oracle_documents WHERE source_file = ?').all(file) as RowOfFile[]).some((row) => fileOf(row)?.near === false);
}

/** The real place of the file; refuses what is not one plain file named as the dry run lists it. */
function place(sqlite: Database, o: GiveBack): string {
  const { root, vaultRoot, file } = o;
  if (!placeOf({ root, vaultRoot }, file) && isOfProject(sqlite, o)) throw new Refused(`That page lies in the folder of a project, and only a file among the server's own notes is given back. When it is closed, it is for its words: all of a private note is in it. ${TAKE_OUT}`);
  if (path.isAbsolute(file) || file.split('/').some((part) => !part || part === '.' || part === '..')) throw new Refused('Name the file as the dry run lists it, from the notes root (ψ/…).');
  const at = placeOf({ root, vaultRoot }, file);
  if (at) return at;
  const there = [root, vaultRoot].flatMap((dir) => (dir ? [fs.lstatSync(path.resolve(dir, file), { throwIfNoEntry: false })] : [])).find(Boolean);
  if (!there) throw new Refused('No such file. One file is named by its whole path; a pattern is not taken.');
  if (there.isDirectory()) throw new Refused('That is a folder. Files are given back one by one.');
  throw new Refused('That is a link, lies behind one, or is not spelled as on the disk. Name the file itself.');
}

/** Why this file may not be given back; null when it may. */
function against(sqlite: Database, o: GiveBack, at: string, tools: string[]): string | null {
  const { root, vaultRoot, file } = o, roots = { root, vaultRoot };
  const ground = groundReader([root, vaultRoot])(file);
  if (ground) return `It lies in the folder or project of the private space ${ground}: it is that space's.`;
  const rows = sqlite.query(`SELECT ${ROW}, rowid AS at FROM oracle_documents WHERE source_file = ? ORDER BY rowid`).all(file) as Array<Row & { at: number }>;
  const theirs = rows.filter((row) => isPrivateSpace(row.tenant_id ?? DEFAULT_TENANT_ID)), mine = rows.filter((row) => (row.tenant_id ?? DEFAULT_TENANT_ID).toLowerCase() === DEFAULT_TENANT_ID);
  if (writers(theirs).length && !tools.length) return 'A private space learned it: a tool of that space stored a note there, and the default space had none before.';
  const traces = tracesNaming(sqlite);
  if ((traces.get(file) ?? []).some((trace) => isPrivateSpace(trace.space))) return 'A trace of a private space names it.';
  if (theirs.length && !(mine[0] && mine[0].at < theirs[0]!.at)) return 'A private space had it in its index first.';
  const plan = planMove(sqlite, roots), doubtful = new Set([...plan.alike, ...plan.stale, ...plan.quotes, ...plan.files.flatMap((item) => item.copies)]);
  if (rows.some((row) => doubtful.has(row.id)) || hasPrivateWords(sqlite, { ...roots, traces, give: [], doubt: new Set() })(at)) return `It has words of a private note. ${TAKE_OUT}`;
  return plan.unproved.includes(file) || plan.named.includes(file) ? null : 'It is not one of the files the dry run lists as closed for the default space too: there is nothing to give back.';
}

/** What it did, or would do. Throws `Refused`. */
export function giveBack(sqlite: Database, o: GiveBack): string {
  const work = sqlite.transaction((): string => {
    const { entries, broken } = readGivenBack(sqlite), mark = { at: o.now ?? Date.now(), by: o.by };
    if (broken) throw new Refused('The list of files given back cannot be read whole. Nothing was written: writing it anew would lose what is in it.');
    let next: GivenBack[], says: string;
    if (o.undo) {
      const here = placeOf(o, o.file), was = path.resolve(o.root, o.file); // the file may be gone: then its entry is found by its name
      const real = here ?? (() => { try { return path.join(fs.realpathSync.native(path.dirname(was)), path.basename(was)); } catch { return was; } })();
      if (!entries.some((entry) => entry.path === real && !entry.undone)) throw new Refused('That file is not given back now.');
      next = entries.map((entry) => (entry.path === real && !entry.undone ? { ...entry, undone: mark } : entry));
      says = 'The file is no longer given back: it is closed again unless something proves it. The entry stays, marked.';
    } else {
      const at = place(sqlite, o);
      if (entries.some((entry) => entry.path === at && !entry.undone)) throw new Refused('That file is given back already. When it is closed all the same, the dry run says so.');
      const tools = namedByPrivateTools(sqlite, { root: o.root, vaultRoot: o.vaultRoot, traces: tracesNaming(sqlite) }).find((item) => item.file === o.file && item.unproved)?.tools ?? [];
      const why = against(sqlite, o, at, tools);
      if (why) throw new Refused(why);
      next = [...entries, { path: at, ...mark, ...(tools.length ? { tools: toolsMark(tools) } : {}) }];
      says = 'The file is the default space\'s own again. It is closed again when it comes to lie in a private space\'s ground, or its own words say that it is one\'s.';
    }
    if (!o.apply) return 'Dry run: nothing was changed. With --apply: ' + says;
    sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3').run(GIVEN_BACK_KEY, JSON.stringify(next), mark.at);
    dropClosedList(sqlite); // the next read makes it anew
    return says;
  });
  return o.apply ? work.immediate() : work.deferred();
}
