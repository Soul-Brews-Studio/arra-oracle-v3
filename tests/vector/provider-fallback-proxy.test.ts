import { expect, test } from 'bun:test';
import { EmbeddingUnavailableError } from '@/vector/embedding-backends.ts';
import { resolveEmbeddingProviderType } from '@/vector/embedder-config.ts';
import { createEmbeddingProvider } from '@/vector/embeddings.ts';
import { trackEnv } from './helpers.ts';

test('embedding provider fallback covers ollama, remote, and none/FTS-only', async () => {
  trackEnv('ORACLE_EMBEDDER_URL', 'http://embed.test/embed');

  expect(resolveEmbeddingProviderType('ollama')).toBe('ollama');
  expect(createEmbeddingProvider('ollama', 'bge-m3').name).toBe('ollama');
  expect(resolveEmbeddingProviderType('remote')).toBe('remote');
  expect(createEmbeddingProvider('remote').name).toBe('remote');

  const chain = createEmbeddingProvider('ollama', 'qwen3-embedding', {
    fallbackChain: ['remote', 'none'],
  });
  expect(chain.name).toBe('ollama>remote');

  const disabled = createEmbeddingProvider('none', 'bge-m3');
  expect(disabled.name).toBe('none');
  try {
    await disabled.embed(['oracle']);
    throw new Error('expected none embedder to fail');
  } catch (error) {
    expect(error).toBeInstanceOf(EmbeddingUnavailableError);
    expect((error as EmbeddingUnavailableError).fallback).toBe('fts5');
    expect((error as Error).message).toContain('FTS5 fallback');
  }
});

