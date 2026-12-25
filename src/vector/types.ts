export type { VectorDocument, VectorQueryResult, VectorStoreAdapter } from './adapter.ts';
import type { EmbedderName } from './embedder-moved.ts';
import type { BuiltinVectorEngine } from './engine-registry.ts';

export type EmbedType = 'query' | 'passage';

/**
 * Embedding provider interface.
 * Separated from storage because ChromaDB handles embeddings internally,
 * while sqlite-vec/Qdrant/LanceDB need external embeddings.
 */
export interface EmbeddingProvider {
  readonly name: string;
  readonly dimensions: number;
  embed(texts: string[], type?: EmbedType): Promise<number[][]>;
  /**
   * Optional: the vector length this provider's service reports for its model, asked before any vector is written
   * (the identity guard reads it). undefined = unknown; throws when the service disagrees with the collection.
   */
  resolveDimensions?(): Promise<number | undefined>;
}

export type EmbedderBackend = 'none' | 'local' | 'remote' | 'ollama';

/** The provider fields hold what the file says: a backend core builds, or the name of one that left core (embedder-moved.ts). */
export interface EmbedderConfig {
  backend?: EmbedderName;
  url?: string;
  model?: string;
  dimensions?: number;
  fallbackChain?: EmbedderName[];
  default?: EmbedderName;
  fallback?: EmbedderName;
  fallbackModel?: string;
  /** Name of a registered embedding service (embedder-registry.ts). When set, `backend` and `url` are not used. */
  service?: string;
  /**
   * Name of a registered embedding service that embeds this collection's QUERIES (query-embedder-split.ts): documents
   * keep embedding through `service`/`backend`, so search does not wait on a far box. Same model and dimensions only.
   */
  queryService?: string;
}

/** A built-in engine, or the name of one core code registers (engine-registry.ts, `isKnownVectorEngine`). */
export type VectorDBType = BuiltinVectorEngine | (string & {});
/** The embedding backends core builds. Three cloud backends left for plugins (#3125): embedder-moved.ts has their names. */
export type EmbeddingProviderType =
  | 'none'
  | 'local'
  | 'remote'
  | 'chromadb-internal'
  | 'ollama';
