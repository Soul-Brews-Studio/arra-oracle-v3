/** Row shapes and blob helpers of the sqlite-vec adapter. Split out when a by-id metadata read (#3388) pushed sqlite-vec.ts past 250 lines. */
import type { VectorQueryResult } from '../types.ts';

export type SqliteVecRow = { id: string; distance: number | null; document: string; metadata: string };
export type SqliteVecEmbeddingRow = { id: string; embedding: Buffer; metadata: string };

export function toBlob(vec: number[]): Buffer {
  return Buffer.from(new Float32Array(vec).buffer);
}

export function fromBlob(blob: unknown): number[] {
  if (blob instanceof Buffer || blob instanceof Uint8Array) {
    return Array.from(new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / 4));
  }
  if (typeof blob === 'string') {
    try { return JSON.parse(blob) as number[]; } catch { return []; }
  }
  return [];
}

export function rowsToResult(rows: SqliteVecRow[]): VectorQueryResult {
  return {
    ids: rows.map((row) => row.id),
    documents: rows.map((row) => row.document),
    distances: rows.map((row) => row.distance ?? 0),
    metadatas: rows.map((row) => JSON.parse(row.metadata)),
  };
}
