/** #3160: ORACLE_VECTOR_DB naming a registered plugin engine keeps that name in the sidecar instead of silently becoming lancedb. */
import { afterEach, expect, test } from 'bun:test';
import { vectorDbType } from '@/vector/proxy-server.ts';
import { registerVectorEngine, unregisterVectorEngine } from '@/vector/engine-registry.ts';

afterEach(() => { unregisterVectorEngine('e-named'); });

test('a registered plugin engine name is kept; an unregistered one still falls back to lancedb', () => {
  expect(vectorDbType('e-named')).toBe('lancedb');
  registerVectorEngine({ name: 'e-named', plugin: 'p', create: () => { throw new Error('not built here'); } });
  expect(vectorDbType('e-named')).toBe('e-named');
  expect(vectorDbType(' E-Named ')).toBe('e-named');
  expect(vectorDbType('lancedb')).toBe('lancedb');
});
