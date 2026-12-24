import { expect, test } from 'bun:test';
import { configToModels, generateDefaultConfig } from '@/vector/config.ts';

test('vector config keeps the name of a collection provider that left core (#3125): the embedder says so at resolve time, the config is not rewritten', () => {
  const base = generateDefaultConfig();
  const models = configToModels({
    ...base,
    embedder: undefined,
    collections: { gemini: { collection: 'gemini_c', model: 'text-embedding-004', provider: 'gemini' } },
  });

  expect(models.gemini.embedder).toEqual({ backend: 'gemini', model: 'text-embedding-004' });
});
