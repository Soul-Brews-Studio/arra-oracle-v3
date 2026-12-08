/** A fake embedding service (docs/design/embedder-contract.md) on a free port, for registry and service-choice tests. */
export interface FakeEmbedderOptions {
  /** Vector length; each vector is filled with `fill` so two services are told apart by their output. */
  dimensions?: number;
  fill?: number;
  /** Models /info lists. null = no /info route at all (plain Ollama). Default: one model `model` at `dimensions`. */
  models?: Array<{ name: string; dimensions: number }> | null;
  healthy?: boolean;
  /** Answer /embed with this status instead of vectors. */
  embedStatus?: number;
}

export function fakeEmbedder(options: FakeEmbedderOptions = {}) {
  const dimensions = options.dimensions ?? 4;
  const requests: Array<{ method: string; path: string; body?: any }> = [];
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      const body = req.method === 'POST' ? await req.json().catch(() => undefined) : undefined;
      requests.push({ method: req.method, path, body });
      if (req.method === 'GET' && path === '/health') return options.healthy === false ? new Response('down', { status: 500 }) : Response.json({ status: 'ok' });
      if (req.method === 'GET' && path === '/info') {
        if (options.models === null) return new Response('not found', { status: 404 });
        return Response.json({ contract: 1, models: options.models ?? [{ name: 'model', dimensions }] });
      }
      if (req.method === 'POST' && path === '/embed') {
        if (options.embedStatus) return Response.json({ error: 'refused' }, { status: options.embedStatus });
        const texts: string[] = body?.texts ?? [];
        return Response.json({ embeddings: texts.map(() => Array(dimensions).fill(options.fill ?? 1)), dimensions });
      }
      return new Response('not found', { status: 404 });
    },
  });
  return { endpoint: `http://127.0.0.1:${server.port}`, requests, stop: () => server.stop(true) };
}
