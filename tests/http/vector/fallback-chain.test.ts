import { expect, mock, test } from 'bun:test';
import { EmbeddingFallbackChain } from '@/vector/fallback-chain.ts';
import type { EmbeddingProvider, EmbedType } from '@/vector/types.ts';

function provider(
  name: string,
  embed: (texts: string[], type?: EmbedType) => Promise<number[][]>,
): EmbeddingProvider {
  return { name, dimensions: 3, embed: mock(embed) };
}

test('EmbeddingFallbackChain uses the first healthy provider', async () => {
  const logs: string[] = [];
  const sleeps: number[] = [];
  const primary = provider('ollama', async () => [[1, 2, 3]]);
  const fallback = provider('remote', async () => [[4, 5, 6]]);
  const chain = new EmbeddingFallbackChain([primary, fallback], {
    logger: (message) => logs.push(message),
    sleep: async (ms) => { sleeps.push(ms); },
  });

  await expect(chain.embed(['hello'], 'query')).resolves.toEqual([[1, 2, 3]]);
  expect(primary.embed).toHaveBeenCalledTimes(1);
  expect(fallback.embed).not.toHaveBeenCalled();
  expect(sleeps).toEqual([]);
  expect(logs).toEqual(["[EmbeddingFallbackChain] provider 'ollama' succeeded"]);
  expect(chain.getStats()).toMatchObject({
    attempts: 1,
    failures: 0,
    successes: 1,
    lastProvider: 'ollama',
    providers: {
      ollama: { attempts: 1, failures: 0, successes: 1 },
      remote: { attempts: 0, failures: 0, successes: 0 },
    },
  });
});

test('EmbeddingFallbackChain falls back in order with exponential backoff', async () => {
  const logs: string[] = [];
  const sleeps: number[] = [];
  const ollama = provider('ollama', async () => { throw new Error('ollama down'); });
  const local = provider('local', async () => { throw new Error('local quota'); });
  const remote = provider('remote', async () => [[7, 8, 9]]);
  const chain = new EmbeddingFallbackChain([ollama, local, remote], {
    backoffFactor: 3,
    initialBackoffMs: 10,
    logger: (message) => logs.push(message),
    maxBackoffMs: 100,
    sleep: async (ms) => { sleeps.push(ms); },
  });

  await expect(chain.embed(['passage'], 'passage')).resolves.toEqual([[7, 8, 9]]);
  expect(ollama.embed).toHaveBeenCalledTimes(1);
  expect(local.embed).toHaveBeenCalledTimes(1);
  expect(remote.embed).toHaveBeenCalledTimes(1);
  expect(sleeps).toEqual([10, 30]);
  expect(logs).toEqual([
    "[EmbeddingFallbackChain] provider 'ollama' failed (Error (11 chars)); falling back to 'local'",
    "[EmbeddingFallbackChain] provider 'local' failed (Error (11 chars)); falling back to 'remote'",
    "[EmbeddingFallbackChain] provider 'remote' succeeded",
  ]);
  expect(chain.getStats()).toMatchObject({
    attempts: 1,
    failures: 2,
    successes: 1,
    lastProvider: 'remote',
    providers: {
      ollama: { attempts: 1, failures: 1, successes: 0, lastError: 'ollama down' },
      local: { attempts: 1, failures: 1, successes: 0, lastError: 'local quota' },
      remote: { attempts: 1, failures: 0, successes: 1 },
    },
  });
});

test('EmbeddingFallbackChain reports failures when no provider succeeds', async () => {
  const sleeps: number[] = [];
  const primary = provider('local', async () => { throw new Error('local missing model'); });
  const remote = provider('remote', async () => { throw new Error('remote timeout'); });
  const chain = new EmbeddingFallbackChain([primary, remote], {
    initialBackoffMs: 5,
    sleep: async (ms) => { sleeps.push(ms); },
    logger: () => undefined,
  });

  await expect(chain.embed(['hello'])).rejects.toThrow('remote timeout');
  expect(sleeps).toEqual([5]);
  expect(chain.getStats()).toMatchObject({
    attempts: 1,
    failures: 2,
    successes: 0,
    providers: {
      local: { attempts: 1, failures: 1, successes: 0, lastError: 'local missing model' },
      remote: { attempts: 1, failures: 1, successes: 0, lastError: 'remote timeout' },
    },
  });
});
