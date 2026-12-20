/**
 * Document storage: SQLite + vector store batching
 */

import { Database } from 'bun:sqlite';
import { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import * as schema from '../db/schema.ts';
import { oracleDocuments } from '../db/schema.ts';
import { enrichTextWithAcronyms } from '../search/acronyms.ts';
import { tenantIdForWrite } from '../middleware/tenant.ts';
import { FTS_DELETE_BY_ID } from '../search/fts-lookup.ts';
import { replaceEntityLinks } from '../search/entity-ranking.ts';
import { chunkDocumentsForIndexing, DEFAULT_CHUNK_CHARS } from './chunker.ts';
import { primeThaiSegments } from '../nlp/thai-chunks.ts';
import type { PointerInput } from '../search/pointer-index.ts';
import { replaceDocumentPointersBatch } from '../search/pointer-batch.ts';
import type { VectorStoreAdapter } from '../vector/types.ts';
import type { OracleDocument } from '../types.ts';
import { ftsContent } from '../search/fts-write.ts';
import { documentTierResolver, sqliteSettingReader } from '../tiers/for-docs.ts';
import { drainNodeReport, machineName, nodeFieldRows, nodeFieldWriter } from '../content-types/node.ts';

export const oracleFts = sqliteTable('oracle_fts', {
  id: text('id').notNull(),
  content: text('content').notNull(),
  concepts: text('concepts').notNull(),
});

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
  opts: { createdBy?: string; tenantId?: string; /** The vault's tier-overrides.json (src/tiers/store.ts). */ tierOverrides?: Record<string, string> } = {}
): Promise<void> {
  const now = Date.now();
  const tenantId = opts.tenantId ?? tenantIdForWrite();
  await primeThaiSegments(sqlite, documents.map((d) => d.content), DEFAULT_CHUNK_CHARS);
  const storedDocuments = chunkDocumentsForIndexing(documents);
  const tierOf = documentTierResolver(sqliteSettingReader(sqlite), opts.tierOverrides);
  const writeNodeFields = nodeFieldWriter(sqlite);
  const machine = machineName();

  // Prepare for vector store
  const ids: string[] = [];
  const contents: string[] = [];
  const metadatas: any[] = [];

  // Only documents that were already indexed have FTS rows / pointers to replace (#3114): a fresh
  // import does no per-chunk deletes. FTS5 `id` is UNINDEXED, so each delete is a full-table scan.
  const existing = existingDocumentIds(sqlite, storedDocuments.map((d) => d.id));
  const pointerInputs: PointerInput[] = [];

  // The store used to be ONE synchronous transaction: a few thousand chunks blocked the event loop for
  // tens of seconds (every endpoint timed out, #3039) and a 16k-doc append never got a turn (#2930).
  // Documents are now written in short slices, each its own transaction, with a yield to the event loop
  // between slices. Writes are idempotent upserts, so a crash between slices only leaves a prefix.
  const deleteFts = sqlite.prepare(FTS_DELETE_BY_ID);
  const writeDoc = (tx: BunSQLiteDatabase<typeof schema>, doc: OracleDocument) => {
      // SQLite metadata - use doc.project if available, fall back to repo project
      const docProject = (doc.project || project)?.toLowerCase();
      const tier = tierOf(doc);
      // Base provenance (src/content-types/): the file is the truth, so a re-index replaces what the frontmatter says.
      const node = doc.node;
      const provenance = { saidBy: node?.said_by ?? null, postedBy: node?.posted_by ?? null, saidAt: node?.said_at ?? null, room: node?.room ?? null, sourceKind: 'file', machine };

      // Drizzle upsert with createdBy: 'indexer'
      tx.insert(oracleDocuments)
        .values({
          id: doc.id,
          tenantId,
          type: doc.type,
          sourceFile: doc.source_file,
          concepts: JSON.stringify(doc.concepts),
          createdAt: doc.created_at,
          updatedAt: doc.updated_at,
          indexedAt: now,
          project: docProject,
          createdBy: node?.ingested_by || opts.createdBy || 'indexer',
          tier,
          ...provenance,
        })
        .onConflictDoUpdate({
          target: oracleDocuments.id,
          set: {
            tenantId,
            type: doc.type,
            sourceFile: doc.source_file,
            concepts: JSON.stringify(doc.concepts),
            updatedAt: doc.updated_at,
            indexedAt: now,
            project: docProject,
            tier,
            ...provenance,
            ...(node?.ingested_by ? { createdBy: node.ingested_by } : {}),
            supersededBy: null,
            supersededAt: null,
            supersededReason: null,
          }
        })
        .run();

      // The type's own fields (node_field). Rows are written only for a note that carries some; a re-indexed note's old rows go.
      writeNodeFields(tenantId, doc.id, nodeFieldRows(doc.type, node), existing.has(doc.id));

      const indexedContent = enrichTextWithAcronyms(doc.content);

      // FTS5 virtual tables have no UNIQUE constraint on id (it's UNINDEXED),
      // so delete-then-insert avoids duplicates across re-index runs.
      if (existing.has(doc.id)) deleteFts.run(doc.id);
      tx.insert(oracleFts).values({
        id: doc.id,
        content: ftsContent(tx, doc.id, indexedContent),
        concepts: doc.concepts.join(' '),
      }).run();
      replaceEntityLinks(sqlite, {
        documentId: doc.id,
        tenantId,
        content: indexedContent,
        concepts: doc.concepts,
        now,
      });
      pointerInputs.push({
        documentId: doc.id,
        tenantId,
        content: indexedContent,
        concepts: doc.concepts,
        timestamp: doc.updated_at || doc.created_at,
      });

      // Vector store metadata (must be primitives, not arrays)
      ids.push(doc.id);
      contents.push(indexedContent);
      metadatas.push({
        type: doc.type,
        tenant_id: tenantId,
        source_file: doc.source_file,
        concepts: doc.concepts.join(','),
        ...(doc.chunk_index !== undefined && { chunk_index: doc.chunk_index }),
        ...(doc.line_start !== undefined && { line_start: doc.line_start }),
        ...(doc.line_end !== undefined && { line_end: doc.line_end }),
      });
  };

  for (let i = 0; i < storedDocuments.length;) {
    const sliceStart = performance.now();
    db.transaction((tx) => {
      do { writeDoc(tx, storedDocuments[i++]); } while (i < storedDocuments.length && performance.now() - sliceStart < SLICE_MS);
    });
    await yieldToEventLoop();
  }
  const nodes = drainNodeReport();
  if (nodes) console.log(`[content-types] own fields written: ${nodes.written}, skipped (bad value): ${nodes.skipped}, notes missing a required field: ${nodes.missingRequired}, unreadable said_at/date: ${nodes.badProvenance}`);
  // Pointer rows are read-merge-written per shared key, so they go in larger slices than the documents.
  for (let i = 0; i < pointerInputs.length; i += POINTER_SLICE) {
    const slice = pointerInputs.slice(i, i + POINTER_SLICE);
    sqlite.transaction(() => replaceDocumentPointersBatch(sqlite, tenantId, slice, slice.map((p) => p.documentId).filter((id) => existing.has(id))))();
    await yieldToEventLoop();
  }

  // Batch insert to vector store in chunks of 100 (skip if no client)
  if (!vectorClient) {
    console.log('Skipping vector indexing (SQLite-only mode)');
    return;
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
      console.error(`Vector batch failed:`, error);
      vectorSuccess = false;
    }
  }

  console.log(`Stored in SQLite${vectorSuccess ? ` + ${vectorClient.name}` : ` (${vectorClient.name} failed)`}`);
}

const SLICE_MS = 40;
const POINTER_SLICE = 250;

/** Let timers, sockets and queued requests run (setImmediate alone starves timers on Bun). */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Ids among `ids` that already have a row in oracle_documents (looked up 500 at a time). */
function existingDocumentIds(sqlite: Database, ids: string[]): Set<string> {
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    if (batch.length === 0) continue;
    const rows = sqlite.query(`SELECT id FROM oracle_documents WHERE id IN (${batch.map(() => '?').join(',')})`).all(...batch) as Array<{ id: string }>;
    for (const row of rows) found.add(row.id);
  }
  return found;
}
