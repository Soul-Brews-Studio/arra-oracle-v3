/** The registry in front of the factory's switch (#3133): registered engines are built first, built-ins keep their case. */
import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createVectorStore } from '@/vector/factory.ts';
import { getVectorEngine, listVectorEngines, registerVectorEngine, unregisterVectorEngine } from '@/vector/engine-registry.ts';
import { BUILTIN_VECTOR_ENGINES } from '@/vector/engine-names.ts';

const fake = (name: string) => ({ name, connect: async () => {}, close: async () => {}, ensureCollection: async () => {}, deleteCollection: async () => {} }) as never; // the factory guards every engine it builds (#3143), so a fake has what the guard wraps
afterEach(() => { for (const engine of listVectorEngines()) unregisterVectorEngine(engine.name); delete process.env.ORACLE_VECTOR_DB; });

describe('vector engine registry', () => {
  test('createVectorStore builds a registered engine, passing the collection and the config', () => {
    const seen: unknown[] = [];
    registerVectorEngine({ name: 'zeta', plugin: 'zeta-plugin', create: (build) => { seen.push(build); return fake('zeta'); } });
    const store = createVectorStore({ type: 'zeta' as never, collectionName: 'col-1', proxyEndpoint: 'http://e' });
    expect(store.name).toBe('zeta');
    expect(seen).toEqual([{ name: 'zeta', collectionName: 'col-1', config: { type: 'zeta', collectionName: 'col-1', proxyEndpoint: 'http://e' } }]);
  });

  test('ORACLE_VECTOR_DB picks a registered engine too', () => {
    registerVectorEngine({ name: 'zeta', plugin: 'p', create: () => fake('zeta') });
    process.env.ORACLE_VECTOR_DB = 'ZETA';
    expect(createVectorStore({ collectionName: 'c' }).name).toBe('zeta');
  });

  test('unregistered, the name is unknown again, and the error lists what exists', () => {
    registerVectorEngine({ name: 'zeta', plugin: 'p', create: () => fake('zeta') });
    unregisterVectorEngine('zeta');
    expect(() => createVectorStore({ type: 'zeta' as never, collectionName: 'c' })).toThrow(/unknown vector engine "zeta".*sqlite-vec, lancedb/);
    registerVectorEngine({ name: 'omega', plugin: 'p', create: () => fake('omega') });
    expect(() => createVectorStore({ type: 'zeta' as never, collectionName: 'c' })).toThrow(/chroma, omega/);
  });

  test('a built-in still goes through its switch case', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vreg-'));
    const store = createVectorStore({ type: 'sqlite-vec', collectionName: 'c', dataPath: path.join(dir, 'v.db'), embeddingProvider: 'none' as never });
    expect(store.name).toBe('sqlite-vec');
  });

  test('a plugin cannot take a built-in name, or a name another plugin holds; core can register a built-in (how #3143 moves one)', () => {
    for (const name of BUILTIN_VECTOR_ENGINES) expect(() => registerVectorEngine({ name, plugin: 'p', create: () => fake(name) })).toThrow('is built in');
    registerVectorEngine({ name: 'zeta', plugin: 'one', create: () => fake('zeta') });
    expect(() => registerVectorEngine({ name: 'zeta', plugin: 'two', create: () => fake('zeta') })).toThrow('already provided by plugin one');
    registerVectorEngine({ name: 'zeta', plugin: 'one', create: () => fake('zeta2') }); // the same plugin again replaces
    expect(getVectorEngine('zeta')!.create({} as never).name).toBe('zeta2');
    registerVectorEngine({ name: 'lancedb', create: () => fake('lancedb') });
    expect(createVectorStore({ type: 'lancedb', collectionName: 'c' }).name).toBe('lancedb');
  });
});
