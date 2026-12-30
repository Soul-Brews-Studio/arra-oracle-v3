import { expect, test } from 'bun:test';
import { resolveEmbeddingFallbackChain } from '@/vector/embedder-config.ts';
import { trackEnv } from './helpers.ts';

test('embedder fallback chain parses configured provider order', () => {
  expect(resolveEmbeddingFallbackChain(['ollama', 'remote', 'local'])).toEqual(['ollama', 'remote', 'local']);
});

test('embedder fallback chain can come from environment', () => {
  try {
    trackEnv('ORACLE_EMBEDDER_CHAIN', 'ollama,remote,local');
    expect(resolveEmbeddingFallbackChain()).toEqual(['ollama', 'remote', 'local']);
  } finally {
    delete process.env.ORACLE_EMBEDDER_CHAIN;
  }
});
