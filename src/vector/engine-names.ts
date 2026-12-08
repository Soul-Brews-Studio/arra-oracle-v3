/** The engines `createVectorStore` builds itself (the `switch` in factory.ts). #3143 moves adapters out by registering them instead. */
export const BUILTIN_VECTOR_ENGINES = ['sqlite-vec', 'lancedb', 'qdrant', 'cloudflare-vectorize', 'proxy', 'turbovec', 'chroma'] as const;
export type BuiltinVectorEngine = typeof BUILTIN_VECTOR_ENGINES[number];
/** What a plugin engine's name may be (plugin.json `vectorEngines[].name`); also what `ORACLE_VECTOR_DB` may say before plugins have loaded. */
export const VECTOR_ENGINE_NAME_RE = /^[a-z][a-z0-9-]*$/;
