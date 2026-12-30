// A private space's question and excerpts are never sent to ORACLE_ASK_LLM_URL, by host.llm or by the client itself (#3436).
// The refusal is the path callers already handle: available() is false, and ask() rejects (the ask plugin then answers from
// the sources alone). fetch is stubbed and counted; the other spaces still reach the endpoint.
import { afterAll, expect, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { createHostLlm, setHostLlmClient } from '@/plugins/sdk/llm.ts';
import { envAskClient, PRIVATE_SPACE_LLM_REFUSED, PRIVATE_SPACE_NO_LLM } from '@/search/llm-client.ts';

const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_ASK_LLM: '1', ORACLE_ASK_LLM_URL: 'http://llm.example/ask' });
const realFetch = globalThis.fetch;
const sent: string[] = [];
globalThis.fetch = (async (_url: unknown, init?: { body?: unknown }) => { sent.push(String(init?.body)); return new Response('made answer'); }) as typeof fetch;
afterAll(() => { globalThis.fetch = realFetch; undo(); });
setHostLlmClient(null);

const prompt = { instruction: 'answer', question: 'where does the indigo kite go?', sources: [] };

test('a private space: host.llm says there is no LLM, ask is refused with a 400, nothing is sent', async () => {
  sent.length = 0;
  await runWithTenant('Vault-A', async () => {
    const llm = createHostLlm();
    expect(llm.available()).toBe(false);
    const error = await llm.ask(prompt).then(() => null, (e: unknown) => e as Error & { status?: number; code?: string });
    expect([error?.message, error?.status, error?.code]).toEqual([PRIVATE_SPACE_NO_LLM, 400, PRIVATE_SPACE_LLM_REFUSED]);
  });
  expect(sent).toEqual([]);
});

test('a client built outside the private space refuses when it is called inside it', async () => {
  sent.length = 0;
  const client = envAskClient()!;
  await expect(runWithTenant('vault-a', () => client(prompt))).rejects.toThrow(PRIVATE_SPACE_NO_LLM);
  expect(sent).toEqual([]);
});

test('other spaces still reach the endpoint', async () => {
  for (const space of [undefined, 'default', 'library']) {
    sent.length = 0;
    await runWithTenant(space, async () => {
      expect(createHostLlm().available()).toBe(true);
      expect(await createHostLlm().ask(prompt)).toBe('made answer');
    });
    expect(sent.length).toBe(1);
    expect(sent[0]).toContain('indigo kite');
  }
});
