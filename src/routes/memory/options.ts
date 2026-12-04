// The store and vector index the memory routes read and write; tests pass their own.
import { memoryStore, type MemoryStore } from './store.ts';
import { memoryVectorIndex, type MemoryVectorIndex } from './vector.ts';

export type MemoryRouteOptions = { store?: MemoryStore; vectorIndex?: MemoryVectorIndex };

export function memoryDeps(options: MemoryRouteOptions): { store: MemoryStore; vectorIndex: MemoryVectorIndex } {
  return { store: options.store ?? memoryStore, vectorIndex: options.vectorIndex ?? memoryVectorIndex };
}
