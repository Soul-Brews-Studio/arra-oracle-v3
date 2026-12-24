/** Why a vector store or its embedder gives no answer (#3436). `message` is safe to show and to log: no space id, path, URL or text. */
export class VectorStoreUnavailable extends Error {
  readonly code = 'vector_store_unavailable';
  constructor(reason: string) { super(reason); this.name = 'VectorStoreUnavailable'; }
}
