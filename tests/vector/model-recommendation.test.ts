import { expect, test } from 'bun:test';
import { recommendEmbeddingModel } from '@/vector/cost-estimation.ts';

test('recommendEmbeddingModel follows Vector Section v2 corpus-size guidance', () => {
  expect(recommendEmbeddingModel(9_999, [])).toContain('Any configured');
  expect(recommendEmbeddingModel(50_000, ['ollama'])).toContain('Ollama/local');
  expect(recommendEmbeddingModel(50_000, ['local'])).toContain('Ollama/local');
  expect(recommendEmbeddingModel(50_000, [])).toContain('priced by its provider');
  expect(recommendEmbeddingModel(100_001, ['remote'])).toContain('GPU acceleration');
});
