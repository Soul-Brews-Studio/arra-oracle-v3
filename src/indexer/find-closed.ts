/**
 * What is closed, found anew: the rows and the shared files are read, and nothing is changed. closed-notes.ts keeps the answer and gives it to every reader.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { planDistilled } from '../cli/notes/distilled.ts';
import { givenNow, placeOf } from '../cli/notes/given-now.ts';
import { ownerlessFiles } from '../cli/notes/ownerless.ts';
import { strayCopies } from '../cli/notes/strays.ts';
import { tracesNaming } from '../cli/notes/traces.ts';
import { unnamedFor } from '../cli/notes/unnamed-files.ts';
import { REPO_ROOT } from '../config.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { vaultOf } from '../vault/vault-of.ts';
import { closedByHand } from './closed-by-hand.ts';
import { indexedByRuns, namedByPrivateTools, onPrivateGround } from './first-indexed.ts';
import { givenPaths, privateState, stampOf } from './given-back.ts';
import { isIndexCopy, partOfPrivateNote, type IdRow } from './index-copy.ts';
import { byCallers } from './note-words.ts';
import { privateSince } from './private-since.ts';
import { fileReader, projectPlaces, realOf } from './row-source.ts';
import { trueToFile } from './true-to-file.ts';

export interface Closed { rows: string[]; /** The space each file may be read in; '' when nobody knows; with ONLY behind it no row says otherwise, with WORDS an index run reads it. */ files: Record<string, string>;
  /** Files left out because a person gave them back (given-back.ts), with what closes when that no longer holds, and what it was judged on. */ given?: Record<string, Given>; state?: string }
export interface Given { space: string; rows: string[]; /** The file when its words were judged. */ stamp: string | null }
export const ONLY = '!'; // first-indexed.ts looked at the rows already: one that seems a tool's may be a run's
export const WORDS = '~'; // a page outside the notes root with words of a private note: a run stores what it says, closed (leave-out.ts), or its owner would only miss it
/** The space beside a file. */
export const spaceIn = (value: string) => value.replace(/[!~]$/, '');

export function findClosed(sqlite: Database, root = REPO_ROOT, vault?: string | null): Closed {
  const out: Closed = { rows: [], files: {} };
  if (privateSpaces().size === 0) return out;
  const state = privateState(sqlite, privateSpaces()); // before anything is read: what comes meanwhile makes the list old
  const vaultRoot = vault === undefined ? vaultOf(sqlite) : vault;
  const rows = new Set<string>(), distilled = planDistilled(sqlite, root), traces = tracesNaming(sqlite);
  const file = sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?');
  const ask = { root, vaultRoot, traces, give: distilled.give, doubt: new Set<string>() }, isTrue = trueToFile(sqlite, (name) => [root, vaultRoot].flatMap((dir) => (dir ? [path.resolve(dir, name)] : [])));
  const strays = strayCopies(sqlite, ask), projects = projectPlaces(root), bases = [root, vaultRoot, ...projects].flatMap((dir) => (dir ? [realOf(dir) + path.sep] : []));
  for (const { space, row, at, onlyRow } of [...strays.sure, ...strays.unsure]) {
    rows.add(row.id);
    if (onlyRow) continue;
    if (!at) out.files[row.source_file] = space;
    else for (const dir of bases) if (at.startsWith(dir)) out.files[at.slice(dir.length).split(path.sep).join('/')] ??= `${space}${WORDS}`;
  }
  for (const id of strays.along) rows.add(id);
  for (const id of [...distilled.give.map(({ row }) => row.id), ...distilled.unsure]) { rows.add(id); const name = (file.get(id) as { f: string }).f; if (isTrue({ id, source_file: name })) out.files[name] = ''; } // the file it was written to, not one it was brought to since
  for (const { file: name, space, how } of unnamedFor(sqlite, ask)) if (how !== 'quotes') out.files[name] = space;
  const byRuns = [...namedByPrivateTools(sqlite, ask), ...indexedByRuns(sqlite, ask).closed];
  const stamps = new Map(givenPaths(sqlite).size ? byRuns.filter((item) => item.unproved).map(({ file: name }) => [name, stampOf(placeOf(ask, name))]) : []); // before the words are read
  const given = givenNow(sqlite, ask, byRuns.filter((item) => item.unproved)), open = byRuns.filter(({ file: name }) => given.has(name));
  for (const { file: name, space, rows: ids } of [...onPrivateGround(sqlite, ask), ...byRuns.filter(({ file: name }) => !given.has(name))]) { out.files[name] ??= `${space}${ONLY}`; for (const id of ids) rows.add(id); }
  for (const { rows: ids } of closedByHand(sqlite, ask)) for (const id of ids) rows.add(id); // the files speak for themselves
  for (const { file: name } of ownerlessFiles(sqlite, ask, privateSince(sqlite, root))) out.files[name] ??= '';
  for (const { file: name, space, rows: ids } of open) {
    if (out.files[name] !== undefined || ids.some((id) => rows.has(id))) { out.files[name] ??= `${space}${ONLY}`; for (const id of ids) rows.add(id); } // another rule closed it
    else { (out.given ??= {})[name] = { space, rows: ids, stamp: stamps.get(name) ?? null }; out.state ??= state; }
  }
  // What an index run made of a closed file is closed too, whatever id it gave the parts. A page of a project has a file of its own, whatever its name: its rows are of that one, also when it was
  // edited since or is gone, unless the closed file has their words. Nor did a run make a row of it that a caller gave that name (note-words.ts).
  const on = sqlite.query('SELECT id, source_file, tenant_id, created_by, project FROM oracle_documents WHERE source_file = ?'), partOf = partOfPrivateNote(sqlite), callers = byCallers(sqlite), { elsewhere, has, filesOf, isAnothers } = fileReader(sqlite, [root, vaultRoot], projects);
  const isFolder = (project: string) => projects.some((dir) => { const at = realOf(path.join(dir, project)); return at !== realOf(root) && fs.existsSync(at); }), near = (name: string) => [root, vaultRoot].flatMap((dir) => (dir ? [path.resolve(dir, name)] : []));
  const ofAnother = (row: IdRow & { project: string | null }, name: string) => !isPrivateSpace(canonicalSpaceId(row.tenant_id ?? 'default')) && (elsewhere(row) === 'sure' || (((!!row.project && isFolder(row.project)) || near(name).some((file) => isAnothers(file, row))) && !filesOf(row).some((file) => has(file, row))));
  for (const [name, value] of Object.entries(out.files)) if (!/[!~]$/.test(value)) for (const row of on.all(name) as Array<IdRow & { project: string | null }>) {
    if (canonicalSpaceId(row.tenant_id ?? 'default') !== value && (value === '' || isIndexCopy(row) || partOf(row)) && !callers.wrote(row.id, value) && !ofAnother(row, name)) rows.add(row.id);
  }
  out.rows = [...rows];
  return out;
}
