/**
 * Read queries of the LanceDB adapter, as functions over an open table. Split out of lancedb.ts when the BL-503 port (#3211)
 * pushed it past the 250-line rule; the adapter keeps connection, checkout and write logic, these only read.
 */
import type { VectorQueryResult } from '../types.ts';


export function rowsToQueryResult(rows: any[]): VectorQueryResult {
  return {
    ids: rows.map((r: any) => r.id), documents: rows.map((r: any) => r.text),
    distances: rows.map((r: any) => r._distance ?? 0), metadatas: rows.map((r: any) => JSON.parse(r.metadata || '{}')),
  };
}

/** Vector search for a query embedding, with an optional metadata filter. Metadata is stored as a Utf8 JSON string and LanceDB's
 * json_extract needs LargeBinary, so the filter runs in JS over 3x the rows. */
export async function searchByEmbedding(table: any, embedding: number[], limit: number, where?: Record<string, any>): Promise<any[]> {
  const fetchLimit = where ? limit * 3 : limit;
  const results = await table.search(embedding).distanceType('cosine').limit(fetchLimit).toArray();
  if (!where) return results;
  return results.filter((r: any) => {
    const meta = JSON.parse(r.metadata || '{}');
    return Object.entries(where).every(([k, v]) => meta[k] === v);
  }).slice(0, limit);
}

/** The nearest neighbours of a stored document (by its own vector, read with a filter query, not a vector search). */
export async function searchNearId(table: any, id: string, nResults: number): Promise<any[]> {
  const rows = await table.query().where(`id = '${id.replaceAll("'", "''")}'`).limit(1).toArray();
  if (rows.length === 0) throw new Error(`No embedding found for document: ${id}`);
  const results = await table.search(Array.from(rows[0].vector)).distanceType('cosine').limit(nResults + 1).toArray();
  return results.filter((r: any) => r.id !== id).slice(0, nResults);
}

export async function allEmbeddings(table: any, limit: number): Promise<{ ids: string[]; embeddings: number[][]; metadatas: any[]; documents: string[] }> {
  const rows = await table.query().limit(limit).toArray();
  return {
    ids: rows.map((r: any) => r.id),
    documents: rows.map((r: any) => r.text),
    embeddings: rows.map((r: any) => Array.from(r.vector)),
    metadatas: rows.map((r: any) => JSON.parse(r.metadata || '{}')),
  };
}

export async function allMetadata(table: any, limit: number): Promise<{ ids: string[]; metadatas: any[] }> {
  const rows = await table.query().select(['id', 'metadata']).limit(limit).toArray();
  return { ids: rows.map((r: any) => r.id), metadatas: rows.map((r: any) => JSON.parse(r.metadata || '{}')) };
}

/** These columns of exactly these ids (the ones stored), no vectors. Chunked so the filter string stays bounded. */
async function byIds(table: any, ids: string[], ...columns: string[]): Promise<any[]> {
  const rows: any[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const list = ids.slice(i, i + 500).map((id) => `'${id.replaceAll("'", "''")}'`).join(', ');
    rows.push(...await table.query().where(`id IN (${list})`).select(['id', ...columns]).toArray());
  }
  return rows;
}

export async function metadataByIds(table: any, ids: string[]): Promise<{ ids: string[]; metadatas: any[] }> {
  const rows = await byIds(table, ids, 'metadata');
  return { ids: rows.map((r: any) => String(r.id)), metadatas: rows.map((r: any) => JSON.parse(r.metadata || '{}')) };
}

export async function documentsByIds(table: any, ids: string[]): Promise<{ ids: string[]; documents: string[]; metadatas: unknown[] }> {
  const rows = await byIds(table, ids, 'text', 'metadata');
  return { ids: rows.map((r: any) => String(r.id)), documents: rows.map((r: any) => String(r.text ?? '')), metadatas: rows.map((r: any) => JSON.parse(r.metadata || '{}')) };
}
