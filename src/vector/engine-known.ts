/**
 * "Is this a vector engine core can build?" (#3143): a built-in, or one a plugin or core registered
 * (engine-registry.ts). The one answer every surface that takes an `adapter` asks, instead of a list of its own:
 * PUT /api/vector/config/:collection, POST /api/vector/collections, oracle_vector_set, `vector-config`, the indexer config route.
 * Registered engines come and go with plugins, so this is read per call and never cached.
 */
import { BUILTIN_VECTOR_ENGINES } from './engine-names.ts';
import { getVectorEngine, registeredVectorEngineNames } from './engine-registry.ts';

export function isKnownVectorEngine(name: unknown): boolean {
  if (typeof name !== 'string' || !name) return false;
  const lower = name.toLowerCase(); // createVectorStore lowercases the type before it looks
  return (BUILTIN_VECTOR_ENGINES as readonly string[]).includes(lower) || !!getVectorEngine(name) || !!getVectorEngine(lower);
}

/** Built-ins first, then what is registered now. */
export function knownVectorEngineNames(): string[] {
  return [...new Set<string>([...BUILTIN_VECTOR_ENGINES, ...registeredVectorEngineNames()])];
}

/** `undefined` when `adapter` is fine; otherwise the sentence an API answers 400 with. */
export function unknownVectorEngineProblem(adapter: unknown): string | undefined {
  return isKnownVectorEngine(adapter) ? undefined : `unknown adapter ${JSON.stringify(adapter)}; use one of: ${knownVectorEngineNames().join(', ')}`;
}
