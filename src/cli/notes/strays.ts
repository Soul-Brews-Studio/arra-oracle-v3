/** Every private note with all its names, for the search of copies other spaces hold under another one (private-note-copies.ts). */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { copiesElsewhere, type Copies, type PrivateNote } from '@/indexer/private-note-copies.ts';
import { olderThan } from '@/indexer/file-evidence.ts';
import type { FoundRow } from '@/indexer/note-and-row.ts';
import { storedBefore } from '@/indexer/note-words.ts';
import { projectPlaces } from '@/indexer/row-source.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { vaultOf } from '@/vault/vault-of.ts';
import { ROW, writers, type Row } from './evidence.ts';
import { readJournal } from './journal.ts';
import { onlyPointedAt } from './given-now.ts';
import { movedOf, tracesNaming, type TraceRef } from './traces.ts';

export interface StrayAsk {
  root: string; vaultRoot?: string | null;
  traces: Map<string, TraceRef[]>;
  /** Notes of the default space that go to a private one: distilled from its trace. */
  give: Array<{ space: string; row: Row }>;
  /** Files whose owner is not certain: nothing found for them is. */
  doubt: Set<string>;
  /** Real places of files a private row only points at (onlyPointedAt). */
  pointedAt?: Set<string>;
}

export function privateNotes(sqlite: Database, { root, vaultRoot, traces, give, doubt, pointedAt }: StrayAsk): PrivateNote[] {
  const out: PrivateNote[] = [];
  const spaces = [...privateSpaces()];
  if (!spaces.length) return out;
  const before = new Map<string, string[]>(); // the names a moved file had, by its present one
  for (const space of spaces) for (const { from, to } of readJournal(root, space)) before.set(to, [...before.get(to) ?? [], from]);
  const isOld = storedBefore(sqlite, root);
  const whereIs = (file: string) => [root, vaultRoot].map((dir) => (dir ? path.resolve(dir, file) : '')).find((file) => file && fs.existsSync(file)) ?? null;
  const add = (space: string, ids: string[], file: string, born: number, unsure = false) => {
    const names = [file, ...before.get(file) ?? []];
    const at = whereIs(file);
    if (at && pointedAt?.has(realOf(at))) { out.push({ space, ids, names: [], file: null, born, old: isOld(born), doubt: true }); return; } // the row only points there
    out.push({ space, ids, names, file: at, born, old: isOld(born), doubt: unsure || names.some((name) => doubt.has(name)) || (at !== null && olderThan(at, born)) });
  };
  const rows = sqlite.query(`SELECT ${ROW} FROM oracle_documents WHERE lower(tenant_id) IN (${spaces.map(() => '?').join(',')}) AND instr(source_file, 'ψ/') > 0`).all(...spaces) as Row[];
  for (const row of writers(rows)) add(canonicalSpaceId(row.tenant_id!), [row.id], row.source_file, row.created_at);
  for (const { space, row } of give) add(space, [row.id], row.source_file, row.created_at);
  const known = new Set(out.flatMap((note) => note.names));
  for (const [file, by] of traces) {
    const space = by.find((trace) => privateSpaces().has(trace.space))?.space;
    if (space && !known.has(file)) add(space, [], file, Math.min(...by.map((trace) => trace.created_at)), by.some((trace) => trace.space !== space));
  }
  // What a trace found lies in its space's folder since the move, under a name without words (traces.ts). What the move left of it elsewhere is known by the one it had.
  for (const to of before.keys()) if (!known.has(to)) for (const trace of movedOf(sqlite, to)) if (privateSpaces().has(trace.space)) add(trace.space, [], to, trace.created_at);
  return out;
}

const realOf = (file: string) => { try { return fs.realpathSync.native(file); } catch { return file; } };
const notesNow = (sqlite: Database, ask: StrayAsk) => privateNotes(sqlite, { ...ask, pointedAt: onlyPointedAt(sqlite, ask) });
export const strayCopies = (sqlite: Database, ask: StrayAsk, coming?: FoundRow[]): Copies => copiesElsewhere(sqlite, notesNow(sqlite, ask), { roots: [ask.root, ask.vaultRoot], projects: projectPlaces(ask.root), coming });

/** For an index run of `space`: the ids of its own rows that are such copies. The notes are looked for where the server keeps them; `folder` is what the run reads. */
export const strayCopiesIn = (sqlite: Database, folder: string, space: string): string[] => {
  const ask = { root: REPO_ROOT, vaultRoot: vaultOf(sqlite), traces: tracesNaming(sqlite), give: [], doubt: new Set<string>() };
  return copiesElsewhere(sqlite, notesNow(sqlite, ask), { roots: [ask.root, ask.vaultRoot, folder], projects: projectPlaces(ask.root), onlySpace: space }).sure.map(({ row }) => row.id);
};
