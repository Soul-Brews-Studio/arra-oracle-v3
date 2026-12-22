import { expect, test } from 'bun:test';
import { generateDefaultConfig } from '@/vector/config.ts';

test('vector config defaults stay FTS-first', () => {
  const defaults = generateDefaultConfig();

  expect(defaults.embedder).toBeUndefined();
  expect(defaults.collections['bge-m3'].provider).toBe('ollama');
  expect(defaults.collections['bge-m3'].embedder).toMatchObject({ backend: 'ollama', model: 'bge-m3' });
});
