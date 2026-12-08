/** The engines `createVectorStore` builds itself (the `switch` in factory.ts). #3143 moves adapters out by registering them instead. */
export const BUILTIN_VECTOR_ENGINES = ['sqlite-vec', 'lancedb', 'qdrant', 'cloudflare-vectorize', 'proxy', 'turbovec', 'chroma'] as const;
