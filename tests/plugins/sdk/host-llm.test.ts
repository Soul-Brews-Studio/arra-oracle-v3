/** host.llm (#3153): the ask client of POST /api/ask, honouring a signal. */
import { afterEach, describe, expect, test } from 'bun:test';
import { createHostLlm, setHostLlmClient } from '@/plugins/sdk/llm.ts';
import { envAskClient } from '@/routes/ask/synthesis.ts';

afterEach(() => setHostLlmClient(null));

describe('host.llm', () => {
  test('ask() hands the client the prompt (sources default to none) and returns what it answered', async () => {
    const seen: unknown[] = [];
    setHostLlmClient(() => async (prompt) => { seen.push(prompt); return '{"answer":"ok"}'; });
    const llm = createHostLlm();
    expect(llm.available()).toBe(true);
    expect(await llm.ask({ instruction: 'judge', question: 'same?' })).toBe('{"answer":"ok"}');
    expect(seen).toEqual([{ instruction: 'judge', question: 'same?', sources: [] }]);
  });

  test('not configured: available() is false and ask() says which variables to set', async () => {
    const saved = { on: process.env.ORACLE_ASK_LLM, url: process.env.ORACLE_ASK_LLM_URL };
    delete process.env.ORACLE_ASK_LLM; delete process.env.ORACLE_ASK_LLM_URL;
    try {
      const llm = createHostLlm();
      expect(llm.available()).toBe(false);
      await expect(llm.ask({ instruction: 'i', question: 'q' })).rejects.toThrow('ORACLE_ASK_LLM=1 and ORACLE_ASK_LLM_URL');
    } finally {
      if (saved.on !== undefined) process.env.ORACLE_ASK_LLM = saved.on;
      if (saved.url !== undefined) process.env.ORACLE_ASK_LLM_URL = saved.url;
    }
  });

  test('a prompt without instruction and question is refused', async () => {
    setHostLlmClient(() => async () => 'x');
    await expect(createHostLlm().ask({ question: 'q' } as never)).rejects.toThrow('needs { instruction, question');
  });

  test('ctx.signal: aborting while the endpoint is still thinking rejects ask() at once', async () => {
    setHostLlmClient(() => () => new Promise(() => {})); // never answers
    const abort = new AbortController();
    const pending = createHostLlm(abort.signal).ask({ instruction: 'i', question: 'q' });
    await Bun.sleep(10); // the client is called and waiting by now
    abort.abort(new Error('handler timed out'));
    await expect(pending).rejects.toThrow('handler timed out');
  });

  test('aborting in the same tick the call started (before the client was loaded) rejects too, it does not wait forever', async () => {
    setHostLlmClient(() => () => new Promise(() => {}));
    const abort = new AbortController();
    const pending = createHostLlm(abort.signal).ask({ instruction: 'i', question: 'q' });
    abort.abort(new Error('same tick'));
    await expect(pending).rejects.toThrow('same tick');
  });

  test('a signal already aborted never reaches the client; a signal in the call wins over the handler\'s', async () => {
    let called = 0;
    setHostLlmClient(() => async () => { called += 1; return 'late'; });
    const gone = new AbortController(); gone.abort(new Error('already'));
    await expect(createHostLlm(gone.signal).ask({ instruction: 'i', question: 'q' })).rejects.toThrow('already');
    expect(called).toBe(0);
    expect(await createHostLlm(gone.signal).ask({ instruction: 'i', question: 'q' }, { signal: new AbortController().signal })).toBe('late');
  });

  test('the signal reaches the client, and through envAskClient the HTTP request itself is aborted', async () => {
    const server = Bun.serve({ port: 0, fetch: () => new Promise<Response>(() => {}) }); // accepts and never answers
    try {
      const client = envAskClient({ ORACLE_ASK_LLM: '1', ORACLE_ASK_LLM_URL: `http://127.0.0.1:${server.port}/` })!;
      const abort = new AbortController();
      const pending = client({ instruction: 'i', question: 'q', sources: [] }, abort.signal);
      abort.abort(new Error('stop'));
      await expect(pending).rejects.toThrow();
    } finally { server.stop(true); }
  });

  test('envAskClient with a working endpoint answers its text, with or without a signal', async () => {
    const server = Bun.serve({ port: 0, fetch: async (req) => new Response(JSON.stringify({ echo: (await req.json() as { question: string }).question })) });
    try {
      const env = { ORACLE_ASK_LLM: 'yes', ORACLE_ASK_LLM_URL: `http://127.0.0.1:${server.port}/` };
      setHostLlmClient(() => envAskClient(env) as never);
      expect(await createHostLlm().ask({ instruction: 'i', question: 'hello' })).toBe('{"echo":"hello"}');
      expect(await createHostLlm(new AbortController().signal).ask({ instruction: 'i', question: 'again' })).toBe('{"echo":"again"}');
    } finally { server.stop(true); }
  });
});
