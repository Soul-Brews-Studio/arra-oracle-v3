import { describe, expect, test } from 'bun:test';
import { parseVectorConfig, toRows } from '../config';
import { firstRunCopy, readFirstRunComplete, resolveFirstRun, writeFirstRunComplete } from '../firstRun';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
}

describe('first-run wizard logic', () => {
  test('fresh install resolves the backend default and the primary collection', () => {
    const cfg = parseVectorConfig({
      source: 'defaults', engine: 'sqlite-vec', resolution: { engine: 'sqlite-vec', source: 'first-run-default' },
      config: { collections: { 'bge-m3': { collection: 'oracle_knowledge_bge_m3', model: 'bge-m3', provider: 'ollama', adapter: 'sqlite-vec', primary: true } } },
    });
    const r = resolveFirstRun(cfg, toRows(cfg), { vector: { count: 0 } });
    expect(r).toMatchObject({ engine: 'sqlite-vec', returningUser: false, count: 0, key: 'bge-m3', collection: 'oracle_knowledge_bge_m3' });
    expect(firstRunCopy(0, r)).toContain('No provider prompt');
  });

  test('saved config or an existing index marks a returning user', () => {
    const cfg = parseVectorConfig({ source: 'file', config: { collections: {} } });
    expect(resolveFirstRun(cfg, [], null)).toMatchObject({ returningUser: true, key: 'bge-m3' });
    expect(resolveFirstRun(null, [], { vector: { count: 5 } }).returningUser).toBe(true);
  });

  test('setup flag round-trips and tolerates broken storage', () => {
    const store = memoryStorage();
    expect(readFirstRunComplete(store)).toBe(false);
    writeFirstRunComplete(true, store);
    expect(readFirstRunComplete(store)).toBe(true);
    writeFirstRunComplete(false, store);
    expect(readFirstRunComplete(store)).toBe(false);
    const broken = { getItem: () => { throw new Error('blocked'); } };
    expect(readFirstRunComplete(broken)).toBe(false);
  });
});
