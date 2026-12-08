/** The engines `createVectorStore` builds itself (the `switch` in factory.ts). #3143 moved qdrant, chroma, cloudflare-vectorize and turbovec out (MOVED_VECTOR_ENGINES, engine-moved.ts). */
export const BUILTIN_VECTOR_ENGINES = ['sqlite-vec', 'lancedb', 'proxy'] as const;
export type BuiltinVectorEngine = typeof BUILTIN_VECTOR_ENGINES[number];
/** What a plugin engine's name may be (plugin.json `vectorEngines[].name`); also what `ORACLE_VECTOR_DB` may say before plugins have loaded. */
export const VECTOR_ENGINE_NAME_RE = /^[a-z][a-z0-9-]*$/;
