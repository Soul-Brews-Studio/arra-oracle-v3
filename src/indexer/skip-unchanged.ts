/**
 * The planner of a re-read: which chunks of this run must be written, and which already are what the file says.
 *
 * Stored `index_hash` (migration 0056) against the hash of the incoming chunk:
 *
 *   no row                     write
 *   ''                         write   (a write started and may not have finished: pointers or jobs can be missing)
 *   equal                      skip    (no upsert, FTS, pointers or job; only a changed tier is a one-column UPDATE)
 *   different                  write
 *   marked by the indexer      write   (its own supersede mark is only undone by a write: the chunk is current again)
 *   NULL (legacy, never hashed) adopt-compare: stored text and columns equal the incoming ones -> only stamp the
 *                              hash; anything else -> write
 *   NULL, a tool stored it and   only stamp the hash: what PUT /api/learn or PATCH /api/doc changed (words, tags, a delete) is in the row
 *   a tool changed it since     alone, and the file has what was there before. Once a person changes the file, it differs -> write
 *
 * A written row carries '' until the caller has committed its pointers and jobs and calls stampHashes: a crash
 * leaves '' (or the old hash), so the next run writes the row again and never skips a half-written one.
 *
 * Kill switches: ORACLE_INDEX_SKIP_UNCHANGED=0 or ORACLE_INDEX_FORCE=1 write everything (the hashes are still
 * stamped); `UPDATE oracle_documents SET index_hash = NULL` returns every row to legacy.
 */

import type { Database } from 'bun:sqlite';
import { saidAtMs } from '../content-types/said-at.ts';
import { enrichTextWithAcronyms } from '../search/acronyms.ts';
import { ftsContentIn } from '../search/fts-lookup.ts';
import type { OracleDocument } from '../types.ts';
import { byIndexRun } from './index-copy.ts';
import { REINDEX_REASON } from './reasons.ts';
import { effectiveProject, hashFieldsOf, indexHashOf, isFileTime, type HashContext } from './index-hash.ts';

export interface PlanContext extends HashContext {
  tierOf: (doc: OracleDocument) => string;
}

export interface RunPlan {
  /** The chunks to write, in the order of the run. */
  write: OracleDocument[];
  /** Hash of every chunk in `write`, stamped after the write is complete (stampHashes). */
  hashes: Map<string, string>;
  /** Chunks whose stored hash equals the incoming one: not touched. */
  unchanged: number;
  /** Legacy rows whose stored text and columns equal the file: only the hash was stamped. */
  adopted: number;
  /** Unchanged or adopted rows whose tier differs from policy: only the tier column was updated. */
  tierUpdated: number;
}

interface StoredRow {
  id: string; index_hash: string | null; tier: string; type: string; source_file: string; concepts: string;
  project: string | null; created_by: string | null; said_by: string | null; posted_by: string | null;
  said_at: number | string | null; room: string | null; created_at: number; updated_at: number; superseded_reason: string | null;
}

const SLICE = 500;
const COLUMNS = 'id, index_hash, tier, type, source_file, concepts, project, created_by, said_by, posted_by, said_at, room, created_at, updated_at, superseded_reason';
const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function skipUnchangedEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.ORACLE_INDEX_SKIP_UNCHANGED !== '0' && env.ORACLE_INDEX_FORCE !== '1';
}

const marks = (n: number) => Array(n).fill('?').join(',');

function storedRows(sqlite: Database, ids: string[]): Map<string, StoredRow> {
  const rows = sqlite.query(`SELECT ${COLUMNS} FROM oracle_documents WHERE id IN (${marks(ids.length)})`).all(...ids) as StoredRow[];
  return new Map(rows.map((row) => [row.id, row]));
}

/** Stored text per id; an id with more than one FTS row joins them with a newline, so it never equals one chunk. */
function storedText(sqlite: Database, ids: string[]): Map<string, string> {
  const text = new Map<string, string>();
  if (ids.length === 0) return text;
  for (const row of sqlite.query(ftsContentIn(ids.length)).all(...ids) as Array<{ id: string; content: string | null }>) {
    const before = text.get(row.id);
    text.set(row.id, before === undefined ? (row.content ?? '') : `${before}\n${row.content ?? ''}`);
  }
  return text;
}

/** A legacy row is what the file says when every column the writer derives from the file already holds it. */
function legacyRowMatches(row: StoredRow, doc: OracleDocument, stored: string | undefined, ctx: PlanContext): boolean {
  if (stored === undefined || stored !== enrichTextWithAcronyms(doc.content)) return false;
  const node = doc.node;
  if (node && Object.keys(node.fields).length > 0) return false; // node_field rows are not checked: write once
  if (row.type !== doc.type || row.source_file !== doc.source_file || row.concepts !== JSON.stringify(doc.concepts)) return false;
  if (row.project !== effectiveProject(doc, ctx.project)) return false;
  if ((row.said_by ?? null) !== (node?.said_by ?? null) || (row.posted_by ?? null) !== (node?.posted_by ?? null)) return false;
  if ((row.room ?? null) !== (node?.room ?? null) || saidAtMs(row.said_at) !== saidAtMs(node?.said_at)) return false;
  if (node?.ingested_by && row.created_by !== node.ingested_by) return false;
  return !isFileTime(doc.updated_at, ctx.runStart) || row.updated_at === doc.updated_at;
}

/** A tool stored the note of this file and changed it since. By the id the server wrote into the file: a row somebody else put on a page holds nothing of it back. */
const changedByTool = (row: StoredRow, doc: OracleDocument) => doc.arra_id === row.id && row.source_file === doc.source_file && !byIndexRun(row.created_by) && row.updated_at !== row.created_at;

export async function planRun(sqlite: Database, documents: OracleDocument[], ctx: PlanContext): Promise<RunPlan> {
  const plan: RunPlan = { write: [], hashes: new Map(), unchanged: 0, adopted: 0, tierUpdated: 0 };
  const skipping = skipUnchangedEnabled();
  const stamp = sqlite.prepare('UPDATE oracle_documents SET index_hash = ? WHERE id = ?');
  const setTier = sqlite.prepare('UPDATE oracle_documents SET tier = ? WHERE id = ?');

  for (let i = 0; i < documents.length; i += SLICE) {
    const slice = documents.slice(i, i + SLICE);
    const hashes = slice.map((doc) => indexHashOf(hashFieldsOf(doc, ctx)));
    const stored = skipping ? storedRows(sqlite, slice.map((doc) => doc.id)) : new Map<string, StoredRow>();
    const legacyIds = slice.filter((doc) => stored.get(doc.id)?.index_hash === null).map((doc) => doc.id);
    const text = storedText(sqlite, legacyIds);
    const stamps: Array<[string, string]> = [];
    const tiers: Array<[string, string]> = [];

    slice.forEach((doc, k) => {
      const row = stored.get(doc.id);
      const same = row !== undefined && row.index_hash !== '' && row.superseded_reason !== REINDEX_REASON
        && (row.index_hash === hashes[k] || (row.index_hash === null && (changedByTool(row, doc) || legacyRowMatches(row, doc, text.get(doc.id), ctx))));
      if (!same) { plan.write.push(doc); plan.hashes.set(doc.id, hashes[k]); return; }
      if (row.index_hash === null) { stamps.push([hashes[k], doc.id]); plan.adopted++; } else plan.unchanged++;
      const tier = ctx.tierOf(doc);
      if (row.tier !== tier) { tiers.push([tier, doc.id]); plan.tierUpdated++; }
    });

    if (stamps.length + tiers.length > 0) {
      sqlite.transaction(() => { for (const args of stamps) stamp.run(...args); for (const args of tiers) setTier.run(...args); })();
    }
    await yieldToEventLoop();
  }
  return plan;
}

/** Mark written rows clean, once their pointers and jobs are committed. 500 ids per transaction, a yield between. */
export async function stampHashes(sqlite: Database, hashes: Map<string, string>, ids: string[]): Promise<void> {
  const stamp = sqlite.prepare('UPDATE oracle_documents SET index_hash = ? WHERE id = ?');
  for (let i = 0; i < ids.length; i += SLICE) {
    const slice = ids.slice(i, i + SLICE);
    sqlite.transaction(() => { for (const id of slice) { const hash = hashes.get(id); if (hash) stamp.run(hash, id); } })();
    await yieldToEventLoop();
  }
}
