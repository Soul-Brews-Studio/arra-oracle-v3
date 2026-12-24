/** #3172: `primaryModelKey` is the one place the default embedding model is decided. */
import { describe, expect, test } from 'bun:test';
import { generateDefaultConfig } from '@/vector/config.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';

function config(primary: string | null, keys = ['bge-m3', 'gemma-ane']) {
  const cfg = generateDefaultConfig();
  const base = cfg.collections['bge-m3'];
  cfg.collections = Object.fromEntries(keys.map((key) => [key, { ...base, collection: `oracle_${key}`, model: key, primary: key === primary }]));
  return cfg;
}

describe('primaryModelKey', () => {
  test('is the collection marked primary, whichever it is', () => {
    expect(primaryModelKey(undefined, config('gemma-ane'))).toBe('gemma-ane');
    expect(primaryModelKey(undefined, config('bge-m3'))).toBe('bge-m3');
  });

  test('follows a flip of the flag', () => {
    const cfg = config('bge-m3');
    cfg.collections['bge-m3'].primary = false;
    cfg.collections['gemma-ane'].primary = true;
    expect(primaryModelKey(undefined, cfg)).toBe('gemma-ane');
  });

  test('with no primary it is bge-m3 when configured, else the first key', () => {
    expect(primaryModelKey(undefined, config(null))).toBe('bge-m3');
    expect(primaryModelKey(undefined, config(null, ['qwen3', 'gemma-ane']))).toBe('qwen3');
  });

  test('a primary that is not in the registry the caller holds (disabled, or injected models) is not used', () => {
    expect(primaryModelKey({ 'bge-m3': {}, nomic: {} }, config('gemma-ane'))).toBe('bge-m3');
    expect(primaryModelKey({ nomic: {} }, config('gemma-ane'))).toBe('nomic');
    expect(primaryModelKey({ 'gemma-ane': {}, nomic: {} }, config('gemma-ane'))).toBe('gemma-ane');
  });

  test('a disabled primary is skipped when the registry comes from the config', () => {
    const cfg = config('gemma-ane');
    cfg.collections['gemma-ane'].enabled = false;
    expect(primaryModelKey(undefined, cfg)).toBe('bge-m3');
  });

  test('nothing configured answers bge-m3, the zero-config default', () => {
    expect(primaryModelKey({}, null)).toBe('bge-m3');
    expect(primaryModelKey(undefined, null)).toBe('bge-m3');
  });
});
