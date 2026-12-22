/**
 * The writes of the sqlite-vec adapter, each one transaction (#3388). With a `guard` the transaction is taken IMMEDIATE
 * (the write lock is held from its first statement) and the guard runs first, reading stored metadata through that same
 * transaction: what it saw cannot change before the rows land, also when another process has the file open. A guard that
 * throws rolls everything back. Without a guard the writes are what they always were.
 */
import { eq, inArray } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type * as schema from '@/db/schema.ts';
import type { sqliteVecEmbeddingsTable, sqliteVecMetadataTable } from '@/db/schema.ts';
import type { VectorDocument } from '../types.ts';
import type { StoredGuard } from '../adapter.ts';
import { fromBlob, toBlob } from './sqlite-vec-rows.ts';
import { rowKey, type ExpectedRow } from './unchanged.ts';

type Db = BunSQLiteDatabase<typeof schema>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Tables = { meta: ReturnType<typeof sqliteVecMetadataTable>; vec: ReturnType<typeof sqliteVecEmbeddingsTable> };
/** Stored metadata text as a value; text that is not JSON is null: the store cannot say what it holds. */
export function parsedOrNull(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}

const missingTable = (error: unknown) => /no such table/i.test(error instanceof Error ? error.message : String(error));

function stored(tx: Tx, meta: Tables['meta'], ids: string[]): { ids: string[]; metadatas: unknown[] } {
  const rows: { id: string; metadata: string }[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    try { rows.push(...tx.select({ id: meta.id, metadata: meta.metadata }).from(meta).where(inArray(meta.id, ids.slice(i, i + 500))).all()); } catch (error) {
      if (!missingTable(error)) throw error; // no collection yet: nothing is stored
    }
  }
  return { ids: rows.map((row) => row.id), metadatas: rows.map((row) => parsedOrNull(row.metadata)) };
}

const mode = (guard: StoredGuard | undefined) => ({ behavior: guard ? 'immediate' : 'deferred' } as const);

export function writeDocuments(db: Db, { meta, vec }: Tables, docs: VectorDocument[], embeddings: number[][], guard?: StoredGuard): void {
  db.transaction((tx) => {
    guard?.((ids) => stored(tx, meta, ids));
    for (let i = 0; i < docs.length; i++) {
      const doc = docs[i];
      tx.delete(meta).where(eq(meta.id, doc.id)).run();
      tx.delete(vec).where(eq(vec.id, doc.id)).run();
      tx.insert(meta).values({ id: doc.id, document: doc.document, metadata: JSON.stringify(doc.metadata) }).run();
      tx.insert(vec).values({ id: doc.id, embedding: toBlob(embeddings[i]) }).run();
    }
  }, mode(guard));
}

export function removeDocuments(db: Db, { meta, vec }: Tables, ids: string[], guard?: StoredGuard): void {
  db.transaction((tx) => {
    guard?.((asked) => stored(tx, meta, asked));
    for (const id of ids) {
      tx.delete(meta).where(eq(meta.id, id)).run();
      tx.delete(vec).where(eq(vec.id, id)).run();
    }
  }, mode(guard));
}

/** Reads and removes in one IMMEDIATE transaction: nothing can write over a row between the two. Returns how many went. */
export function removeUnchanged(db: Db, { meta, vec }: Tables, expected: ExpectedRow[]): number {
  return db.transaction((tx) => {
    let removed = 0;
    for (const row of expected) {
      const text = tx.select({ document: meta.document, metadata: meta.metadata }).from(meta).where(eq(meta.id, row.id)).get();
      const blob = tx.select({ embedding: vec.embedding }).from(vec).where(eq(vec.id, row.id)).get();
      const stored = text && blob ? parsedOrNull(text.metadata) as Record<string, unknown> | null : null;
      if (!stored || rowKey({ id: row.id, document: text!.document, metadata: stored, vector: fromBlob(blob!.embedding) }) !== rowKey(row)) continue;
      tx.delete(meta).where(eq(meta.id, row.id)).run();
      tx.delete(vec).where(eq(vec.id, row.id)).run();
      removed++;
    }
    return removed;
  }, { behavior: 'immediate' });
}
