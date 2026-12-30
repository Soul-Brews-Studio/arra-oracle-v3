/** #3125: a provider that left core is refused by name. It is never built as something else, and no other provider answers for it. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { resolveEmbedder } from '@/vector/embedder-resolver.ts';
import { createEmbeddingProvider } from '@/vector/embeddings.ts';
import { EmbeddingUnavailableError } from '@/vector/embedding-backends.ts';
import { clearMovedEmbedderLogForTests } from '@/vector/embedder-moved-service.ts';
import { fakeFetch } from '@tests/helpers/legacy-embedder-path.ts';

const quiet = console.warn;
beforeEach(() => { console.warn = () => {}; clearMovedEmbedderLogForTests(); });
afterEach(() => { console.warn = quiet; });

test('createEmbeddingProvider throws a sentence naming the provider and the plugin to install', () => {
  expect(() => createEmbeddingProvider('openai' as never)).toThrow(/"openai" moved to plugin arra-embed-openai \(Soul-Brews-Studio\/arra-embed-openai\), which is not installed/);
  expect(() => createEmbeddingProvider('gemini' as never)).toThrow(/"gemini" left core and no plugin provides it/);
  expect(() => createEmbeddingProvider('cloudflare-ai' as never)).toThrow(/"cloudflare-ai" left core and no plugin provides it/);
});

test('a collection that names one resolves to an unavailable provider error, which search answers with full text', () => {
  for (const name of ['openai', 'gemini', 'cloudflare-ai'] as const) {
    expect(() => resolveEmbedder({ embeddingProvider: name, embeddingModel: 'm' })).toThrow(EmbeddingUnavailableError);
    expect(() => resolveEmbedder({ embeddingProvider: name, embeddingModel: 'm' })).toThrow(new RegExp(`"${name}"`));
  }
});

test('no silent fallback: the chain behind a removed provider is not tried in its place', async () => {
  const fake = fakeFetch();
  try {
    expect(() => resolveEmbedder({ embeddingProvider: 'openai', embeddingModel: 'm', embeddingFallbackChain: ['ollama'] })).toThrow(/arra-embed-openai/);
    expect(fake.calls).toEqual([]);
  } finally { fake.restore(); }
});

test('a removed provider behind a working one is left out of the chain, and said once', async () => {
  const lines: string[] = [];
  console.warn = (line: string) => lines.push(String(line));
  const first = resolveEmbedder({ embeddingProvider: 'ollama', embeddingModel: 'm', embeddingFallbackChain: ['gemini'] });
  const second = resolveEmbedder({ embeddingProvider: 'ollama', embeddingModel: 'm', embeddingFallbackChain: ['gemini'] });
  expect(first.name).toBe('ollama');
  expect(second.name).toBe('ollama');
  expect(lines.filter((line) => line.includes('"gemini"'))).toHaveLength(1);
});
