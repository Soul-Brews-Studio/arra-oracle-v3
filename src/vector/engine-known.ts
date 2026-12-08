/**
 * "Is this a vector engine core can build?" (#3143): a built-in, or one a plugin or core registered
 * (engine-registry.ts). The one answer every surface that takes an `adapter` asks, instead of a list of its own:
 * PUT /api/vector/config/:collection, POST /api/vector/collections, oracle_vector_set, `vector-config`, the indexer config route.
 * Registered engines come and go with plugins, so this is read per call and never cached.
 */
import { BUILTIN_VECTOR_ENGINES, VECTOR_ENGINE_NAME_RE } from './engine-names.ts';
import { getVectorEngine, registeredVectorEngineNames } from './engine-registry.ts';
import { MOVED_VECTOR_ENGINES, unknownVectorEngineMessage } from './engine-moved.ts';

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
  if (isKnownVectorEngine(adapter)) return undefined;
  const lower = typeof adapter === 'string' ? adapter.toLowerCase() : '';
  if (lower && Object.hasOwn(MOVED_VECTOR_ENGINES, lower)) return unknownVectorEngineMessage(lower, knownVectorEngineNames()); // qdrant, chroma, ...: the plugin to install
  return `unknown adapter ${JSON.stringify(adapter)}; use one of: ${knownVectorEngineNames().join(', ')}`;
}

/**
 * `ORACLE_VECTOR_DB` at startup (src/config/validate.ts): a built-in, or the name of a plugin's engine. Plugins have not loaded yet,
 * so a well-formed name is let through and the factory answers for it when it is used.
 */
export function vectorDbEnvProblem(value: string | undefined): string | undefined {
  const name = value?.trim();
  if (!name || isKnownVectorEngine(name) || VECTOR_ENGINE_NAME_RE.test(name.toLowerCase())) return undefined;
  return `ORACLE_VECTOR_DB must be one of ${BUILTIN_VECTOR_ENGINES.join(', ')}, or the name of a plugin's vector engine (lowercase letters, digits, "-"); received "${name}".`;
}
