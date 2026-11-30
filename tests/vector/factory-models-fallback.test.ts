import { expect, test } from 'bun:test';
import { getEmbeddingModels } from '../../src/vector/factory.ts';
import { DEFAULT_SAFE_VECTOR_ENGINE } from '../../src/config/defaults.ts';

test('vector store model registry returns default-safe sqlite-vec defaults when config is absent', () => {
  const models = getEmbeddingModels(null);

  expect(Object.keys(models).sort()).toEqual(['bge-m3', 'nomic', 'qwen3']);
  expect(Object.values(models).every((model) => model.adapter === DEFAULT_SAFE_VECTOR_ENGINE)).toBe(true);
});
