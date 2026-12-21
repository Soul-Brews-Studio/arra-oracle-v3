import { expect, test } from 'bun:test';
import {
  estimateEmbeddingCost,
  estimateEmbeddingCosts,
  estimateFallbackChainCost,
  isCostProvider,
} from '@/vector/cost-estimation.ts';

test('embedding cost estimates clamp unsafe counts and preserve explicit model only for matching provider', () => {
  const single = estimateEmbeddingCost({
    docs: 1_234.9,
    tokensPerDoc: 0,
    provider: 'remote',
    model: 'custom-remote',
  });
  const comparison = estimateEmbeddingCosts(single, ['remote', 'remote', 'local']);

  expect(single).toMatchObject({
    docs: 1234,
    tokensPerDoc: 1,
    totalTokens: 1234,
    model: 'custom-remote',
  });
  expect(comparison.remote?.model).toBe('custom-remote');
  expect(comparison.local?.model).toBe('nomic-embed-text');
  expect(Object.keys(comparison)).toEqual(['remote', 'local']);
});

test('fallback cost estimates dedupe providers and summarize free chains', () => {
  const estimate = estimateFallbackChainCost(
    { docs: 10, tokensPerDoc: 500 },
    ['local', 'local', 'remote'],
  );

  expect(estimate.providers).toEqual(['local', 'remote']);
  expect(estimate.worstCaseUsd).toBe(0);
  expect(estimate.summary).toContain('stays free/local');
  // The cloud backends left core (#3125): core prices none of them.
  for (const gone of ['openai', 'gemini', 'cloudflare-ai']) expect(isCostProvider(gone)).toBe(false);
  expect(isCostProvider('remote')).toBe(true);
  expect(isCostProvider('bogus')).toBe(false);
});
