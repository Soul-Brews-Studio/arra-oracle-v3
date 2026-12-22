/**
 * The engines core knows: the ones `createVectorStore` builds in its `switch` (factory.ts), plus any core code registers here.
 * Nothing in the product registers one since the engine plugins were retired (docs/RETIRED.md, #3461); the private-space
 * route walks use it to put a counting store behind the real factory and its guard.
 */
import type { VectorStoreAdapter } from './adapter.ts';
import type { VectorStoreConfig } from './factory.ts';

export const BUILTIN_VECTOR_ENGINES = ['sqlite-vec', 'lancedb', 'proxy'] as const;
export type BuiltinVectorEngine = typeof BUILTIN_VECTOR_ENGINES[number];

export interface VectorEngineBuild { name: string; collectionName: string; config: VectorStoreConfig }
export interface VectorEngine {
  name: string;
  create(build: VectorEngineBuild): VectorStoreAdapter;
}

const engines = new Map<string, VectorEngine>();

export function registerVectorEngine(engine: VectorEngine): void { engines.set(engine.name, engine); }
export function unregisterVectorEngine(name: string): boolean { return engines.delete(name); }
export function getVectorEngine(name: string): VectorEngine | undefined { return engines.get(name); }
export function listVectorEngines(): VectorEngine[] { return [...engines.values()]; }
export function registeredVectorEngineNames(): string[] { return [...engines.keys()]; }

export function isKnownVectorEngine(name: unknown): boolean {
  if (typeof name !== 'string' || !name) return false;
  const lower = name.toLowerCase(); // createVectorStore lowercases the type before it looks
  return (BUILTIN_VECTOR_ENGINES as readonly string[]).includes(lower) || !!getVectorEngine(name) || !!getVectorEngine(lower);
}

/** Built-ins first, then what is registered now. */
export function knownVectorEngineNames(): string[] {
  return [...new Set<string>([...BUILTIN_VECTOR_ENGINES, ...registeredVectorEngineNames()])];
}

export function unknownVectorEngineMessage(type: string): string {
  return `unknown vector engine "${type}" (ORACLE_VECTOR_DB or vector-server.json adapter); use one of: ${knownVectorEngineNames().join(', ')}`;
}

/** `undefined` when `adapter` is fine; otherwise the sentence an API answers 400 with. */
export function unknownVectorEngineProblem(adapter: unknown): string | undefined {
  if (isKnownVectorEngine(adapter)) return undefined;
  return `unknown adapter ${JSON.stringify(adapter)}; use one of: ${knownVectorEngineNames().join(', ')}`;
}

/**
 * `ORACLE_VECTOR_DB` at startup (src/config/validate.ts). A well-formed name is let through, so a data dir that still
 * names a retired engine starts; the factory answers for it when it is used.
 */
export function vectorDbEnvProblem(value: string | undefined): string | undefined {
  const name = value?.trim();
  if (!name || isKnownVectorEngine(name) || /^[a-z][a-z0-9-]*$/.test(name.toLowerCase())) return undefined;
  return `ORACLE_VECTOR_DB must be one of ${BUILTIN_VECTOR_ENGINES.join(', ')}; received "${name}".`;
}
