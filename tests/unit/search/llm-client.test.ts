/** envAskClient (src/search/llm-client.ts): the client the sleep-consolidation worker shares with the ask plugin (#3136). */
import { afterEach, expect, test } from 'bun:test';
import { envAskClient, type AskPrompt } from '@/search/llm-client.ts';

const savedFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = savedFetch; });
const prompt: AskPrompt = { instruction: 'i', question: 'q', sources: [] };

test('off unless ORACLE_ASK_LLM is 1, true or yes (any case) and ORACLE_ASK_LLM_URL is set', () => {
  expect(envAskClient({})).toBeUndefined();
  expect(envAskClient({ ORACLE_ASK_LLM: '1' })).toBeUndefined();
  expect(envAskClient({ ORACLE_ASK_LLM_URL: 'http://m.local/x' })).toBeUndefined();
  expect(envAskClient({ ORACLE_ASK_LLM: '0', ORACLE_ASK_LLM_URL: 'http://m.local/x' })).toBeUndefined();
  expect(envAskClient({ ORACLE_ASK_LLM: '1', ORACLE_ASK_LLM_URL: '   ' })).toBeUndefined();
  for (const on of ['1', 'true', 'YES', 'Yes']) expect(typeof envAskClient({ ORACLE_ASK_LLM: on, ORACLE_ASK_LLM_URL: 'http://m.local/x' })).toBe('function');
});

test('POSTs the prompt as JSON to the trimmed URL and returns the reply text', async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => { seen.push({ url, init }); return new Response('{"answer":"a"}'); }) as never;
  const client = envAskClient({ ORACLE_ASK_LLM: 'true', ORACLE_ASK_LLM_URL: ' http://m.local/x ' })!;
  expect(await client(prompt)).toBe('{"answer":"a"}');
  expect(seen[0].url).toBe('http://m.local/x');
  expect([seen[0].init.method, (seen[0].init.headers as Record<string, string>)['content-type'], seen[0].init.body]).toEqual(['POST', 'application/json', JSON.stringify(prompt)]);
});

test('a non-2xx reply is an error naming the status', async () => {
  globalThis.fetch = (async () => new Response('no', { status: 503 })) as never;
  await expect(envAskClient({ ORACLE_ASK_LLM: '1', ORACLE_ASK_LLM_URL: 'http://m.local/x' })!(prompt)).rejects.toThrow('ask LLM endpoint failed (503)');
});
