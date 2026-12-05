// Ported from d03aed04 by mdes-innova (PR #2929): token-gated remote Ollama.
import { afterEach, expect, test } from 'bun:test';
import { OllamaEmbeddings } from '../../src/vector/embeddings.ts';

const realFetch = globalThis.fetch;
const saved = { a: process.env.ORACLE_OLLAMA_TOKEN, b: process.env.OLLAMA_TOKEN };
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const [k, v] of [['ORACLE_OLLAMA_TOKEN', saved.a], ['OLLAMA_TOKEN', saved.b]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

function capture(status = 200) {
  const seen: Array<Record<string, string>> = [];
  globalThis.fetch = (async (_u: any, init: any) => {
    seen.push(init.headers);
    return status === 200
      ? new Response(JSON.stringify({ embeddings: [[1, 2, 3]] }))
      : new Response('denied', { status });
  }) as any;
  return seen;
}

test('sends Authorization: Bearer from ORACLE_OLLAMA_TOKEN', async () => {
  delete process.env.OLLAMA_TOKEN;
  process.env.ORACLE_OLLAMA_TOKEN = 'secret-1';
  const seen = capture();
  await new OllamaEmbeddings({ baseUrl: 'http://gpu:11434' }).embed(['x']);
  expect(seen[0].Authorization).toBe('Bearer secret-1');
});

test('config.token wins over env; no token means no header', async () => {
  process.env.ORACLE_OLLAMA_TOKEN = 'env-tok';
  let seen = capture();
  await new OllamaEmbeddings({ token: 'cfg-tok' }).embed(['x']);
  expect(seen[0].Authorization).toBe('Bearer cfg-tok');
  delete process.env.ORACLE_OLLAMA_TOKEN; delete process.env.OLLAMA_TOKEN;
  seen = capture();
  await new OllamaEmbeddings().embed(['x']);
  expect('Authorization' in seen[0]).toBe(false);
});

test('401 names the cause and the env vars', async () => {
  process.env.ORACLE_EMBED_ATTEMPTS = '1';
  delete process.env.ORACLE_OLLAMA_TOKEN; delete process.env.OLLAMA_TOKEN;
  capture(401);
  try {
    await expect(new OllamaEmbeddings({ baseUrl: 'http://gpu:11434' }).embed(['x'])).rejects.toThrow(/ORACLE_OLLAMA_TOKEN/);
  } finally { delete process.env.ORACLE_EMBED_ATTEMPTS; }
});
