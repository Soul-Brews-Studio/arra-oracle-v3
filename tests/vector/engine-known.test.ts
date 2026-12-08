/** isKnownVectorEngine (#3143): built-ins and what is registered now, read per call; config validation uses it instead of a list. */
import { afterEach, describe, expect, test } from 'bun:test';
import { isKnownVectorEngine, knownVectorEngineNames, unknownVectorEngineProblem } from '@/vector/engine-known.ts';
import { listVectorEngines, registerVectorEngine, unregisterVectorEngine } from '@/vector/engine-registry.ts';
import { BUILTIN_VECTOR_ENGINES } from '@/vector/engine-names.ts';
import { validateEnv } from '@/config/validate.ts';

afterEach(() => { for (const engine of listVectorEngines()) unregisterVectorEngine(engine.name); });
const register = (name: string) => registerVectorEngine({ name, plugin: 'p', create: () => ({}) as never });
const env = (value: string) => () => validateEnv({ env: { HOME: '/tmp/arra-home', ORACLE_VECTOR_DB: value }, emitOptionalWarnings: false });

describe('isKnownVectorEngine', () => {
  test('every built-in is known; an unregistered name, a non-string and an empty string are not', () => {
    for (const name of BUILTIN_VECTOR_ENGINES) expect(isKnownVectorEngine(name)).toBe(true);
    for (const bad of ['e-live', '', undefined, null, 7]) expect(isKnownVectorEngine(bad)).toBe(false);
  });

  test('a registered engine is known while it is registered, in any case, and unknown again after', () => {
    register('e-live');
    expect(isKnownVectorEngine('e-live')).toBe(true);
    expect(isKnownVectorEngine('E-Live')).toBe(true);
    expect(knownVectorEngineNames()).toEqual([...BUILTIN_VECTOR_ENGINES, 'e-live']);
    unregisterVectorEngine('e-live');
    expect(isKnownVectorEngine('e-live')).toBe(false);
    expect(knownVectorEngineNames()).toEqual([...BUILTIN_VECTOR_ENGINES]);
  });

  test('the problem sentence names the bad adapter and lists what exists now', () => {
    expect(unknownVectorEngineProblem('lancedb')).toBeUndefined();
    register('e-live');
    expect(unknownVectorEngineProblem('e-live')).toBeUndefined();
    expect(unknownVectorEngineProblem('nope')).toBe(`unknown adapter "nope"; use one of: ${[...BUILTIN_VECTOR_ENGINES, 'e-live'].join(', ')}`);
  });
});

describe('ORACLE_VECTOR_DB at startup', () => {
  test('a plugin engine name passes before plugins load; a malformed name is refused with the built-ins listed', () => {
    expect(env('my-engine')).not.toThrow();
    expect(env('turbovec')).not.toThrow();
    expect(env('Bad Name!')).toThrow(/ORACLE_VECTOR_DB must be one of sqlite-vec, lancedb, proxy, or the name of a plugin's vector engine/);
  });
});
