/**
 * A registry in front of the `switch` in factory.ts (#3133, for #3143): `createVectorStore` asks here first and falls
 * through to its switch for the built-ins. A plugin's `vectorEngines` entries land here
 * (src/plugins/vector-engine-registration.ts); when #3143 moves an adapter out of core, it registers itself here and
 * its `case` leaves the switch.
 *
 * A plugin cannot register a built-in name: a plugin never replaces `lancedb` under a running server. Core can (that is how #3143 moves one).
 */
import type { VectorStoreAdapter } from './adapter.ts';
import type { VectorStoreConfig } from './factory.ts';
import { BUILTIN_VECTOR_ENGINES } from './engine-names.ts';

export interface VectorEngineBuild { name: string; collectionName: string; config: VectorStoreConfig }
export interface VectorEngine {
  name: string;
  /** The plugin that provides it; absent for an engine registered by core. */
  plugin?: string;
  create(build: VectorEngineBuild): VectorStoreAdapter;
}

const engines = new Map<string, VectorEngine>();

/** Throws for a plugin registering a built-in name, or a name another provider already holds. Registering the same plugin's name again replaces it. */
export function registerVectorEngine(engine: VectorEngine): void {
  if (engine.plugin && (BUILTIN_VECTOR_ENGINES as readonly string[]).includes(engine.name)) throw new Error(`vector engine "${engine.name}" is built in and cannot be registered`);
  const held = engines.get(engine.name);
  if (held && held.plugin !== engine.plugin) throw new Error(`vector engine "${engine.name}" is already provided by ${held.plugin ? `plugin ${held.plugin}` : 'core'}`);
  engines.set(engine.name, engine);
}

export function unregisterVectorEngine(name: string): boolean { return engines.delete(name); }
export function getVectorEngine(name: string): VectorEngine | undefined { return engines.get(name); }
export function listVectorEngines(): VectorEngine[] { return [...engines.values()]; }
export function registeredVectorEngineNames(): string[] { return [...engines.keys()]; }
