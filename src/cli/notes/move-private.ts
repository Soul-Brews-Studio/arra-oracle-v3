/**
 * The apply step of `notes move-private-files`: each file of a private space goes from the shared folder to the space's
 * own, and what other spaces hold of it goes with it. Backup first (the database and every file, each checked). Then per
 * file: a journal line, a copy whose head says whose it is, then in ONE transaction the rows, the notes handed over and the index copies, but only if
 * the file still is what was copied; then its tier entry; and only then the old file is taken away (take-away.ts).
 * Whatever step a kill hits, the row names a file that is there, and the next run finishes. The caller holds the database
 * alone (hold-db.ts). An edit made meanwhile by hand is kept: the copy is made again, or the edit is put beside it.
 */
import type { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { dropMap3dDisk } from '@/db/map3d-disk.ts';
import * as schema from '@/db/schema.ts';
import { isTextOf } from '@/indexer/file-evidence.ts';
import { ownerLines, setHeadLines } from '@/indexer/note-head.ts';
import { forgetPrivateIds, forgetPrivateNames } from '@/indexer/forget-private-ids.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { noteVectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { keepOutOfGit, spaceRoot } from '@/vault/space-files.ts';
import { DEFAULT_TENANT_ID, runWithTenant } from '@/middleware/tenant.ts';
import { overridesPath, readOverrides, removeFrom, writeOverride } from '@/tiers/store.ts';
import { writeBackup } from './backup.ts';
import { giveTo } from './give-to.ts';
import { append, readJournal, synced, wasCopied, syncedDir, type Entry } from './journal.ts';
import { overridesOf, sha256File, type MovePlan, type PrivateFile } from './private-files.ts';
import { tracesOf } from './traces.ts';
import { setAside, settleHeld, takeAway } from './take-away.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';

export type Step = 'copy' | 'row' | 'override' | 'remove' | 'end';
export interface MoveOptions {
  sqlite: Database; dbPath: string; root: string; plan: MovePlan; backup: string;
  /** Rows whose vectors go: named in the backup, which does not hold the vectors. */
  vectors?: string[];
  /** Tests stop the run, or change a file, here: called before each step of a file, and once before the last step. */
  onStep?: (step: Step, file: PrivateFile | null) => void;
}
export interface MoveResult { moved: number; finished: number; rows: number; given: number; copies: number; overrides: number; /** Files somebody changed while they were moved: the change is kept. */ edited: number; /** A file nobody can say belongs to the note lies under its old name: it stays, and is counted. */ left: number; /** Files the disk refused (no right to write, gone meanwhile): left as they are, the next run tries again. */ failed: string[] }

export function movePrivateFiles(o: MoveOptions): MoveResult {
  const { sqlite, root, plan } = o;
  writeBackup({ sqlite, root, backup: o.backup, vectors: [...new Set([...plan.stale, ...plan.files.flatMap((file) => [...file.copies, ...file.give]), ...plan.rowsOnly.map((row) => row.id), ...o.vectors ?? []])], spaces: plan.counts.map((count) => count.space) }, [...plan.files.map(({ base, from }) => ({ base, from })), ...plan.finish.map((entry) => ({ base: entry.base ?? root, from: entry.from }))]);
  const result: MoveResult = { moved: 0, finished: 0, rows: 0, given: 0, copies: 0, overrides: 0, edited: 0, left: 0, failed: [] };
  for (const { held, ...entry } of plan.finish) {
    if (!goesOn(entry.from, result, () => { if (held) { settleHeld(root, entry); append(root, entry.to, { done: entry.to }); } else finish(o, entry, result); })) continue;
    result.finished += 1;
  }
  for (const file of plan.files) goesOn(file.from, result, () => moveOne(o, file, result));
  sqlite.transaction(() => {
    for (const { space, id } of plan.rowsOnly) { giveTo(sqlite, id, space); result.given += 1; }
    result.copies += dropCopies(sqlite, plan.stale);
    forgetPrivateIds(sqlite);
    for (const { space } of plan.counts) forgetPrivateNames(sqlite, space, readJournal(root, space).map((entry) => entry.from));
  }).immediate();
  o.onStep?.('end', null);
  refreshClosed(sqlite, root, { vault: plan.vault });
  for (const { space } of plan.counts) for (const [key] of overridesOf(sqlite, root, space)) result.overrides += moveOverride(root, space, key, key);
  dropMap3dDisk(o.dbPath); // the kept answers of the map name notes of the space they were built for;
  return result;
}

/** One file the disk refuses does not keep the others from being moved. A full or broken disk stops the run. */
function goesOn(name: string, result: MoveResult, step: () => void): boolean {
  try { step(); return true; } catch (error) {
    const { code } = error as { code?: string };
    if (!code || !/^E[A-Z]+$/.test(code) || ['ENOSPC', 'EDQUOT', 'EIO', 'EROFS'].includes(code)) throw error;
    result.failed.push(`${name} (${code})`);
    return false;
  }
}

function moveOne(o: MoveOptions, file: PrivateFile, result: MoveResult): void {
  const { sqlite, root } = o;
  const from = path.resolve(file.base, file.from), to = path.resolve(root, file.to);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  keepOutOfGit(spaceRoot(root, file.space));
  for (let attempt = 1; ; attempt += 1) {
    const old = fs.readFileSync(from), text = signedBytes(old, file.space), sha256 = hashOf(old), copy = hashOf(text);
    const entry: Entry = { from: file.from, to: file.to, sha256, ...(copy !== sha256 ? { copy } : {}), ...(file.base !== root ? { base: file.base } : {}) };
    // No row names a file that is at `to` already: it is left from a run that was cut short, or from before a database was put back.
    // A copy of an earlier state of this file goes; any other text is kept aside.
    const other = fs.existsSync(to) ? sha256File(to) : copy;
    if (other !== copy) { if (wasCopied(root, file.to, other)) fs.unlinkSync(to); else setAside(to); }
    append(root, file.to, entry);
    o.onStep?.('copy', file);
    if (!fs.existsSync(to)) {
      const { atime, mtime, mode } = fs.statSync(from);
      synced(`${to}.partial`, text, 'w');
      fs.utimesSync(`${to}.partial`, atime, mtime);
      fs.chmodSync(`${to}.partial`, mode & 0o777);
      fs.renameSync(`${to}.partial`, to);
      syncedDir(path.dirname(to));
    }
    if (sha256File(to) !== copy) throw new Error('A copy does not match its file: stopped. Every note is still where its row says.');
    o.onStep?.('row', file);
    const done = sqlite.transaction(() => {
      if (sha256File(from) !== sha256) return null; // changed since it was read: copy it again
      const rows = pointRowsAt(sqlite, file);
      for (const id of file.give) giveTo(sqlite, id, file.space);
      return { rows, copies: dropCopies(sqlite, file.copies) };
    }).immediate();
    if (!done) {
      if (attempt === 5) throw new Error('A file keeps changing while it is moved: stopped. It is still where its row says.');
      continue;
    }
    result.rows += done.rows; result.copies += done.copies; result.given += file.give.length;
    o.onStep?.('override', file);
    finish(o, entry, result, () => o.onStep?.('remove', file));
    result.moved += 1;
    return;
  }
}

const hashOf = (bytes: Uint8Array) => new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
/** The file as the space itself would have written it: it says whose it is (note-head.ts). One that is not UTF-8 text goes as it is; its folder says it. */
function signedBytes(old: Buffer, space: string): Buffer {
  const text = old.toString('utf-8');
  return Buffer.from(text).equals(old) ? Buffer.from(setHeadLines(text, ownerLines(space))) : old;
}

/** The steps after the rows: each may have been done by a run that was cut short. */
function finish({ sqlite, root }: MoveOptions, entry: Entry, result: MoveResult, before?: () => void): void {
  const space = entry.to.split('/')[2]!;
  result.overrides += moveOverride(root, space, entry.from, entry.to);
  before?.();
  const { edited, left } = takeAway(root, entry, (file) => isNoteAt(sqlite, entry.to, file));
  if (edited) result.edited += 1;
  if (left) result.left += 1;
}

/** Is this file the note whose row names `to`, by its text or its id? A trace's file has no row: only its bytes say so (take-away.ts). */
function isNoteAt(sqlite: Database, to: string, file: string): boolean {
  const ids = (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').all(to) as Array<{ id: string }>).map((row) => row.id);
  try { return isTextOf(sqlite, file, ids); } catch { return false; }
}

/** One note's tier entry goes to the space's own list, under its present path. What that list says already is newer than the shared one. */
function moveOverride(root: string, space: string, from: string, to: string): number {
  const shared = overridesPath(root, DEFAULT_TENANT_ID), own = overridesPath(root, space);
  const old = readOverrides(shared)[from], mine = readOverrides(own);
  const tier = mine[to] ?? mine[from] ?? old;
  if (tier !== undefined && mine[to] !== tier) runWithTenant(space, () => writeOverride(root, to, tier));
  if (from !== to) removeFrom(own, from);
  removeFrom(shared, from);
  return old === undefined ? 0 : 1;
}

/** The rows of the space on the file, and its traces. */
function pointRowsAt(sqlite: Database, file: PrivateFile): number {
  let changes = 0;
  for (const from of [file.from, ...file.spelled]) changes += sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE source_file = ? AND lower(tenant_id) = ?').run(file.to, from, file.space).changes;
  for (const id of file.give) changes += sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(file.to, id).changes;
  for (const trace of tracesOf(sqlite, file.space)) {
    let list: unknown;
    try { list = JSON.parse(trace.found_learnings); } catch { continue; }
    if (!Array.isArray(list) || !list.includes(file.from)) continue;
    sqlite.query('UPDATE trace_log SET found_learnings = ? WHERE trace_id = ?').run(JSON.stringify(list.map((item) => (item === file.from ? file.to : item))), trace.trace_id);
  }
  return changes;
}

function dropCopies(sqlite: Database, ids: string[]): number {
  noteVectorsToRemove(sqlite, ids);
  removeDocuments({ sqlite, db: drizzle(sqlite, { schema }) as never }, ids);
  if (ids.length) forgetPrivateIds(sqlite, ids); // in the same step: a later run does not know these ids any more
  return ids.length;
}
