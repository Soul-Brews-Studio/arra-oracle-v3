/**
 * The per-document write of storeDocuments: one SQLite upsert, FTS row, entity links, pointer input and
 * vector metadata for a single chunk. Moved out of storage.ts unchanged; the closure it used to read is
 * now the explicit DocWriteContext, and every statement runs in the same order.
 */

import { Database, type Statement } from 'bun:sqlite';
import { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { sql } from 'drizzle-orm';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import * as schema from '../db/schema.ts';
import { oracleDocuments } from '../db/schema.ts';
import { enrichTextWithAcronyms } from '../search/acronyms.ts';
import { replaceEntityLinks } from '../search/entity-ranking.ts';
import type { PointerInput } from '../search/pointer-index.ts';
import type { OracleDocument } from '../types.ts';
import { ftsContent } from '../search/fts-write.ts';
import type { documentTierResolver } from '../tiers/for-docs.ts';
import { nodeFieldRows, type nodeFieldWriter } from '../content-types/node.ts';
import type { DupMarker } from './duplicate-marks.ts';
import { REINDEX_REASON } from './reasons.ts';
import { replacedReader } from './replaced-notes.ts';

export const oracleFts = sqliteTable('oracle_fts', {
  id: text('id').notNull(),
  content: text('content').notNull(),
  concepts: text('concepts').notNull(),
});

/** What the writer reads from storeDocuments, and the three arrays it appends to (pointers, vector ids/contents/metadata). */
export interface DocWriteContext {
  sqlite: Database;
  project: string | null;
  tenantId: string;
  now: number;
  createdBy: string | undefined;
  machine: string;
  existing: Set<string>;
  /** The caller stamps index_hash once pointers and jobs are committed (skip-unchanged.ts): the row is '' (in flight) until then, NULL (legacy) otherwise. */
  hashed: boolean;
  deleteFts: Statement;
  tierOf: ReturnType<typeof documentTierResolver>;
  writeNodeFields: ReturnType<typeof nodeFieldWriter>;
  /** Records each chunk's text fingerprint and marks a copy of another vault's note (duplicate-marks.ts); null without the table. */
  dup: DupMarker | null;
  pointerInputs: PointerInput[];
  ids: string[];
  contents: string[];
  metadatas: any[];
}

export function makeDocWriter(ctx: DocWriteContext) {
  const { sqlite, project, tenantId, now, createdBy, machine, existing, hashed, deleteFts, tierOf, writeNodeFields, dup, pointerInputs, ids, contents, metadatas } = ctx;
  const replaced = replacedReader(sqlite, tenantId, now);
  return (tx: BunSQLiteDatabase<typeof schema>, doc: OracleDocument) => {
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
        createdBy: node?.ingested_by || createdBy || 'indexer',
        tier,
        ...provenance,
        ...(existing.has(doc.id) ? {} : replaced(doc)), // a rebuild: the file says what replaced the note
        indexHash: hashed ? '' : null,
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
          indexHash: hashed ? '' : null,
          // Only the indexer's own mark is undone by a re-read; a person's supersede, verify or soft delete stays.
          supersededBy: sql`CASE WHEN ${oracleDocuments.supersededReason} = ${REINDEX_REASON} THEN NULL ELSE ${oracleDocuments.supersededBy} END`,
          supersededAt: sql`CASE WHEN ${oracleDocuments.supersededReason} = ${REINDEX_REASON} THEN NULL ELSE ${oracleDocuments.supersededAt} END`,
          supersededReason: sql`CASE WHEN ${oracleDocuments.supersededReason} = ${REINDEX_REASON} THEN NULL ELSE ${oracleDocuments.supersededReason} END`,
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
    dup?.record(doc.id, indexedContent);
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
}
