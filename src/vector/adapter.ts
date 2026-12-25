/**
 * Runtime-neutral vector store adapter contract.
 *
 * Keep this boundary free of local-only runtime imports so the same contract
 * can be implemented by Bun/local stores and Cloudflare Worker sidecars.
 */

export interface VectorDocument {
  id: string;
  document: string;
  metadata: Record<string, string | number>;
  /**
   * Optional precomputed embedding. When present, adapters MUST use this
   * vector and skip the embedder. Lets a caller (e.g. the indexer worker
   * loop) embed once and route the vector to the storage tier without a
   * second Ollama round-trip.
   *
   * Vector dimension MUST match the collection's column dim or the storage
   * write will fail. Adapters that don't yet honor this field fall back to
   * embedding (the default behavior is preserved — the field is optional).
   */
  vector?: number[];
}

export interface VectorQueryResult {
  ids: string[];
  documents: string[];
  distances: number[];
  metadatas: any[];
}

/**
 * A check that runs inside the adapter's write transaction (#3388). `read` answers the stored ids + metadata of the ids asked,
 * as that transaction sees them; the guard throws to stop the write, and then nothing of it is stored.
 */
export type StoredGuard = (read: (ids: string[]) => { ids: string[]; metadatas: any[] }) => void;

/**
 * Pluggable vector store interface.
 * Any vector DB (ChromaDB, sqlite-vec, Qdrant, LanceDB) implements this.
 */
export interface VectorStoreAdapter {
  readonly name: string;
  connect(): Promise<void>;
  close(): Promise<void>;
  ensureCollection(): Promise<void>;
  deleteCollection(): Promise<void>;
  addDocuments(docs: VectorDocument[]): Promise<void>;
  /** Delete specific vector rows by document/chunk id without dropping the collection. */
  deleteDocuments?(ids: string[]): Promise<void>;
  /** Like getStats, but an open error other than "no such table" throws instead of reading as 0 (LanceDB). */
  getStatsStrict?(): Promise<{ count: number }>;
  /**
   * Replace collection contents without dropping/recreating the table.
   *
   * This is optional because not every backend has an efficient whole-table
   * replace primitive. Callers that hold long-lived handles (MCP/server) rely
   * on this for reindex paths: drop/recreate invalidates LanceDB table handles
   * in sibling processes and can produce silent vector-store corruption (#987).
   */
  replaceDocuments?(docs: VectorDocument[]): Promise<void>;
  /**
   * Merge the small data fragments a stream of small writes leaves behind (#3185). Optional: a store with nothing to merge
   * leaves it out. `before`/`after` are the fragment counts when the backend can say; the caller times the call itself.
   */
  compact?(): Promise<{ before?: number; after?: number }>;
  query(text: string, limit?: number, where?: Record<string, any>): Promise<VectorQueryResult>;
  queryById(id: string, nResults?: number): Promise<VectorQueryResult>;
  queryByVector?(vector: number[], nResults?: number): Promise<VectorQueryResult>;
  getStats(): Promise<{ count: number }>;
  getCollectionInfo(): Promise<{ count: number; name: string }>;
  /** Ids of all rows whose id starts with any of `prefixes` (exact prefix match). */
  listIdsByPrefix?(prefixes: string[]): Promise<string[]>;
  getAllEmbeddings?(limit?: number): Promise<{
    ids: string[];
    embeddings: number[][];
    metadatas: any[];
    documents?: string[];
  }>;
  /**
   * Ids + metadata only, no vectors and no text. Callers that only compare ids
   * (entity backfill) must use this: reading vectors for a 180k-row sidecar
   * costs ~1.7 GB of RSS per pass for data that is never looked at (#3116).
   */
  getAllMetadata?(limit?: number): Promise<{ ids: string[]; metadatas: any[] }>;
  /**
   * Ids + metadata of exactly these ids: the stored ones come back, an id that is not stored is left out (#3388).
   * A write that must know whose vector an id is (host.vector) reads this instead of the whole store.
   */
  getMetadataByIds?(ids: string[]): Promise<{ ids: string[]; metadatas: any[] }>;
  /** The text and the metadata beside the vectors of exactly these ids, as they were stored; an id that is not stored is left out. They tell whose words a vector was made from. */
  getDocumentsByIds?(ids: string[]): Promise<{ ids: string[]; documents: string[]; metadatas: unknown[] }>;
  /**
   * `addDocuments` / `deleteDocuments` with `guard` run first, in the same transaction as the write (#3388): what the guard
   * read cannot change before the write lands, also when another process writes the store. Only an adapter with real
   * transactions has these (sqlite-vec); for the others the caller holds a lock in its own process.
   */
  addDocumentsGuarded?(docs: VectorDocument[], guard: StoredGuard): Promise<void>;
  deleteDocumentsGuarded?(ids: string[], guard: StoredGuard): Promise<void>;
}
