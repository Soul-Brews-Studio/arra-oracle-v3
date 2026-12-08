import { afterEach, describe, expect, it } from 'bun:test';
import { EmbeddingUnavailableError, RemoteHttpEmbeddings, embedderBaseUrl } from '@/vector/embedding-backends.ts';

type Handler = (req: Request, body: any) => Response | Promise<Response>;
const servers: Array<ReturnType<typeof Bun.serve>> = [];

/** A fake embedding service on a free port; `requests` records every call. */
function fake(routes: Record<string, Handler>) {
  const requests: Array<{ method: string; path: string; body: any }> = [];
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      const body = req.method === 'POST' ? await req.json().catch(() => undefined) : undefined;
      requests.push({ method: req.method, path, body });
      const handler = routes[`${req.method} ${path}`];
      return handler ? handler(req, body) : new Response('not found', { status: 404 });
    },
  });
  servers.push(server);
  const base = `http://127.0.0.1:${server.port}`;
  return { base, requests, client: (opts: { model?: string } = {}) => new RemoteHttpEmbeddings({ url: `${base}/embed`, retryDelayMs: 0, timeoutMs: 2000, ...opts }) };
}

afterEach(() => { while (servers.length) servers.pop()!.stop(true); });

describe('embedder contract: POST /embed', () => {
  it('sends texts, input, type and model; reads the native shape', async () => {
    const svc = fake({ 'POST /embed': () => Response.json({ embeddings: [[1, 2, 3]], model: 'm', dimensions: 3 }) });
    const vectors = await svc.client({ model: 'bge-m3' }).embed(['hello'], 'query');
    expect(vectors).toEqual([[1, 2, 3]]);
    expect(svc.requests[0].body).toEqual({ texts: ['hello'], input: ['hello'], type: 'query', model: 'bge-m3' });
  });

  it('reads the OpenAI shape and puts vectors in index order', async () => {
    const svc = fake({ 'POST /embed': () => Response.json({ data: [{ index: 1, embedding: [2, 2] }, { index: 0, embedding: [1, 1] }] }) });
    expect(await svc.client().embed(['a', 'b'])).toEqual([[1, 1], [2, 2]]);
  });

  it('reads the single-embedding shape', async () => {
    const svc = fake({ 'POST /embed': () => Response.json({ embedding: [4, 5, 6] }) });
    expect(await svc.client().embed(['only'])).toEqual([[4, 5, 6]]);
  });

  it('keeps the order of the native shape and learns the dimension from the first vector', async () => {
    const svc = fake({ 'POST /embed': (_r, body) => Response.json({ embeddings: body.texts.map((t: string) => [t.length, 0, 0, 0]) }) });
    const client = svc.client();
    expect(await client.embed(['a', 'bb', 'ccc'])).toEqual([[1, 0, 0, 0], [2, 0, 0, 0], [3, 0, 0, 0]]);
    expect(client.dimensions).toBe(4);
  });

  it('retries a 503 once and succeeds on the second answer', async () => {
    let calls = 0;
    const svc = fake({ 'POST /embed': () => (++calls === 1 ? Response.json({ error: 'warming up' }, { status: 503 }) : Response.json({ embeddings: [[7]] })) });
    expect(await svc.client().embed(['x'])).toEqual([[7]]);
    expect(svc.requests.filter((r) => r.path === '/embed')).toHaveLength(2);
  });

  it('retries a 429 once, then gives up if the second answer is 429 too', async () => {
    const svc = fake({ 'POST /embed': () => Response.json({ error: 'slow down' }, { status: 429 }) });
    await expect(svc.client().embed(['x'])).rejects.toThrow(/429/);
    expect(svc.requests).toHaveLength(2);
  });

  it('does not retry a 400', async () => {
    const svc = fake({ 'POST /embed': () => Response.json({ error: 'bad input' }, { status: 400 }) });
    await expect(svc.client().embed(['x'])).rejects.toBeInstanceOf(EmbeddingUnavailableError);
    expect(svc.requests).toHaveLength(1);
  });

  it('fails loudly when the vector count differs from the text count', async () => {
    const svc = fake({ 'POST /embed': () => Response.json({ embeddings: [[1, 2]] }) });
    await expect(svc.client().embed(['a', 'b'])).rejects.toThrow(/count 1 does not match input count 2/);
  });
});

describe('embedder contract: GET /health and GET /info', () => {
  it('health is true on 2xx and false on an error status or a dead port', async () => {
    const up = fake({ 'GET /health': () => Response.json({ status: 'ok' }) });
    expect(await up.client().health()).toBe(true);
    const down = fake({ 'GET /health': () => new Response('no', { status: 500 }) });
    expect(await down.client().health()).toBe(false);
    const dead = new RemoteHttpEmbeddings({ url: 'http://127.0.0.1:1/embed', timeoutMs: 500 });
    expect(await dead.health()).toBe(false);
  });

  it('info is null when the service has no /info route', async () => {
    const svc = fake({});
    expect(await svc.client().info()).toBeNull();
  });

  it('info parses a valid answer and drops invalid model entries', async () => {
    const svc = fake({ 'GET /info': () => Response.json({ contract: 1, models: [
      { name: 'bge-m3', dimensions: 1024, maxBatch: 32, maxInputChars: 8000 },
      { name: 'broken' },
      { name: 'small', dimensions: 384 },
    ] }) });
    expect(await svc.client().info()).toEqual({ contract: 1, models: [
      { name: 'bge-m3', dimensions: 1024, maxBatch: 32, maxInputChars: 8000 },
      { name: 'small', dimensions: 384 },
    ] });
  });

  it('info is null when the body lists no valid model', async () => {
    const svc = fake({ 'GET /info': () => Response.json({ contract: 1, models: [] }) });
    expect(await svc.client().info()).toBeNull();
  });
});

describe('embedderBaseUrl', () => {
  it('strips /embed, else falls back to the origin', () => {
    expect(embedderBaseUrl('http://h:1/x/embed')).toBe('http://h:1/x');
    expect(embedderBaseUrl('http://h:1/x/embed/')).toBe('http://h:1/x');
    expect(embedderBaseUrl('http://h:11434/api/embed')).toBe('http://h:11434/api');
    expect(embedderBaseUrl('http://h:11434/v1/embeddings')).toBe('http://h:11434');
  });
});
