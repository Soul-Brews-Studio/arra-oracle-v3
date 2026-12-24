/**
 * Document storage: SQLite + vector store batching
 */

import { Database } from 'bun:sqlite';
import { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import * as schema from '../db/schema.ts';
import { tenantIdForWrite } from '../middleware/tenant.ts';
import { FTS_DELETE_BY_ID } from '../search/fts-lookup.ts';
import { chunkDocumentsForIndexing, DEFAULT_CHUNK_CHARS } from './chunker.ts';
import { primeThaiSegments } from '../nlp/thai-chunks.ts';
import type { PointerInput } from '../search/pointer-index.ts';
import { replacePointersForRun } from '../search/pointer-run.ts';
import type { VectorStoreAdapter } from '../vector/types.ts';
import type { OracleDocument } from '../types.ts';
import { documentTierResolver, sqliteSettingReader } from '../tiers/for-docs.ts';
import { drainNodeReport, machineName, nodeFieldWriter } from '../content-types/node.ts';
import { makeDocWriter } from './write-doc.ts';
import { makeDupMarker } from './duplicate-marks.ts';
import { existingRowsById, logTakeovers, refuseTakeovers } from './takeover-guard.ts';
import { filesOfOtherSpaces } from './other-space-notes.ts';
import { errorForLog } from '../util/log-text.ts';

// The table definition moved with the writer; importers of storage.ts keep their import.
export { oracleFts } from './write-doc.ts';

/**
 * Store documents in SQLite + vector store
 * Uses Drizzle for type-safe inserts and sets createdBy: 'indexer'
 */
export async function storeDocuments(
  sqlite: Database,
  db: BunSQLiteDatabase<typeof schema>,
  vectorClient: VectorStoreAdapter | null,
  project: string | null,
  documents: OracleDocument[],
  opts: { createdBy?: string; tenantId?: string; /** The vault's tier-overrides.json (src/tiers/store.ts). */ tierOverrides?: Record<string, string>; /** The caller stamps index_hash after pointers and jobs (skip-unchanged.ts): rows are written with '' until then. */ hashed?: boolean; /** What the source files are relative to. */ root?: string } = {}
): Promise<Set<string>> {
  const now = Date.now();
  const tenantId = opts.tenantId ?? tenantIdForWrite();
  await primeThaiSegments(sqlite, documents.map((d) => d.content), DEFAULT_CHUNK_CHARS);
  const chunked = chunkDocumentsForIndexing(documents);
  const tierOf = documentTierResolver(sqliteSettingReader(sqlite), opts.tierOverrides);
  const writeNodeFields = nodeFieldWriter(sqlite);
  const machine = machineName();

  // Prepare for vector store
  const ids: string[] = [];
  const contents: string[] = [];
  const metadatas: any[] = [];

  // Only documents that were already indexed have FTS rows / pointers to replace (#3114): a fresh
  // import does no per-chunk deletes. FTS5 `id` is UNINDEXED, so each delete is a full-table scan.
  const existingRows = existingRowsById(sqlite, chunked.map((d) => d.id));
  const existing = new Set(existingRows.keys());
  // An id that already belongs to another source_file, project or tenant is not overwritten (takeover-guard.ts).
  // Nor is any part of a note another space wrote stored for this one (other-space-notes.ts).
  const theirs = filesOfOtherSpaces(sqlite, chunked, tenantId, { root: opts.root });
  if (theirs.size > 0) console.log(`Left out ${theirs.size} note(s) another space wrote`);
  const takeovers = refuseTakeovers(theirs.size ? chunked.filter((d) => !theirs.has(d.source_file)) : chunked, existingRows, project, tenantId);
  logTakeovers(takeovers);
  const storedDocuments = takeovers.accepted;
  const acceptedIds = new Set(storedDocuments.map((d) => d.id));
  /** Ids refused by the takeover guard or left out as another space's: the caller must not supersede or queue jobs for them. */
  const refusedIds = new Set(chunked.map((d) => d.id).filter((id) => !acceptedIds.has(id)));
  const pointerInputs: PointerInput[] = [];

  // The store used to be ONE synchronous transaction: a few thousand chunks blocked the event loop for
  // tens of seconds (every endpoint timed out, #3039) and a 16k-doc append never got a turn (#2930).
  // Documents are now written in short slices, each its own transaction, with a yield to the event loop
  // between slices. Writes are idempotent upserts, so a crash between slices only leaves a prefix.
  const deleteFts = sqlite.prepare(FTS_DELETE_BY_ID);
  const writeDoc = makeDocWriter({ sqlite, project, tenantId, now, createdBy: opts.createdBy, machine, existing, hashed: opts.hashed === true, deleteFts, tierOf, writeNodeFields, dup: makeDupMarker(sqlite, tenantId, now), pointerInputs, ids, contents, metadatas });

  for (let i = 0; i < storedDocuments.length;) {
    const sliceStart = performance.now();
    db.transaction((tx) => {
      do { writeDoc(tx, storedDocuments[i++]); } while (i < storedDocuments.length && performance.now() - sliceStart < SLICE_MS);
    });
    await yieldToEventLoop();
  }
  const nodes = drainNodeReport();
  if (nodes) console.log(`[content-types] own fields written: ${nodes.written}, skipped (bad value): ${nodes.skipped}, notes missing a required field: ${nodes.missingRequired}, unreadable said_at/date: ${nodes.badProvenance}`);
  // Pointers: the replaced ids are removed in ONE pass for the run, the new ones merged per generation (pointer-run.ts).
  await replacePointersForRun(sqlite, tenantId, pointerInputs, pointerInputs.map((p) => p.documentId).filter((id) => existing.has(id)));

  // Batch insert to vector store in chunks of 100 (skip if no client)
  if (!vectorClient) {
    console.log('Skipping vector indexing (SQLite-only mode)');
    return refusedIds;
  }

  const BATCH_SIZE = 100;
  let vectorSuccess = true;

  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const batchIds = ids.slice(i, i + BATCH_SIZE);
    const batchContents = contents.slice(i, i + BATCH_SIZE);
    const batchMetadatas = metadatas.slice(i, i + BATCH_SIZE);

    try {
      const vectorDocs = batchIds.map((id, idx) => ({
        id,
        document: batchContents[idx],
        metadata: batchMetadatas[idx]
      }));
      await vectorClient.addDocuments(vectorDocs);
      console.log(`Vector batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(ids.length / BATCH_SIZE)} stored`);
    } catch (error) {
      console.error(`Vector batch failed:`, errorForLog(error));
      vectorSuccess = false;
    }
  }

  console.log(`Stored in SQLite${vectorSuccess ? ` + ${vectorClient.name}` : ` (${vectorClient.name} failed)`}`);
  return refusedIds;
}

const SLICE_MS = 40;

/** Let timers, sockets and queued requests run (setImmediate alone starves timers on Bun). */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
