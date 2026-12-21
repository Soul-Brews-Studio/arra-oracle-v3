import { afterEach, expect, mock, test } from 'bun:test';
import {
  clearEmbeddingProviderAutoDetectCache,
  detectEmbeddingProviders,
} from '@/vector/auto-detect.ts';

afterEach(() => {
  clearEmbeddingProviderAutoDetectCache();
});

test('detects the Ollama models, and only Ollama: a cloud API key in the environment is not a backend (#3125)', async () => {
  const fetcher = mock(async (input: string | URL | Request) => {
    expect(String(input)).toBe('http://localhost:11434/api/tags');
    return Response.json({
      models: [{ name: 'bge-m3' }, { name: 'nomic-embed-text' }],
    });
  }) as unknown as typeof fetch;

  const providers = await detectEmbeddingProviders({
    env: {
      OPENAI_API_KEY: 'sk-test',
      GEMINI_API_KEY: 'gemini-test',
      CF_ACCOUNT_ID: 'cf-account',
      CF_API_TOKEN: 'cf-token',
    },
    fetcher,
  });

  expect(providers).toEqual([
    {
      provider: 'ollama',
      status: 'available',
      models: ['bge-m3', 'nomic-embed-text'],
    },
  ]);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('uses the OLLAMA_HOST alias for the Ollama address', async () => {
  const fetcher = mock(async (input: string | URL | Request) => {
    expect(String(input)).toBe('http://ollama.internal:11434/api/tags');
    return Response.json({ models: [] });
  }) as unknown as typeof fetch;

  const providers = await detectEmbeddingProviders({
    env: { OLLAMA_HOST: 'ollama.internal:11434' },
    fetcher,
  });

  expect(providers).toEqual([{ provider: 'ollama', status: 'available', models: [] }]);
});

test('marks Ollama unavailable when its probe fails', async () => {
  const fetcher = mock(async () => new Response('down', { status: 503 })) as unknown as typeof fetch;

  const providers = await detectEmbeddingProviders({ env: {}, fetcher });

  expect(providers).toEqual([{ provider: 'ollama', status: 'unavailable' }]);
});

test('caches detection results until forced', async () => {
  let calls = 0;
  const fetcher = mock(async () => Response.json({
    models: [{ name: `model-${++calls}` }],
  })) as unknown as typeof fetch;

  const first = await detectEmbeddingProviders({ env: {}, fetcher });
  const cached = await detectEmbeddingProviders({ env: {}, fetcher });
  const refreshed = await detectEmbeddingProviders({ env: {}, fetcher, force: true });

  expect(first).toEqual([{ provider: 'ollama', status: 'available', models: ['model-1'] }]);
  expect(cached).toEqual(first);
  expect(refreshed).toEqual([{ provider: 'ollama', status: 'available', models: ['model-2'] }]);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
