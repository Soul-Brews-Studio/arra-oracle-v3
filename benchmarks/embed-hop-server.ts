/**
 * The "plugin" side of benchmarks/embed-http-vs-inprocess.ts: a loopback server that speaks the embedder contract
 * (docs/design/embedder-contract.md: POST /embed, GET /health) and answers with an in-process EmbeddingProvider.
 * That is the shape of an embedder plugin: arra's RemoteHttpEmbeddings on one side, the provider on the other.
 *
 *   bun benchmarks/embed-hop-server.ts                                  # the fake embedder (transport cost only)
 *   bun benchmarks/embed-hop-server.ts --upstream <ollama url> --model <name>   # proxies to an Ollama-shaped service
 *
 * Run as a script it binds 127.0.0.1 on a free port and prints `PORT <n>` on its first line.
 */
import { OllamaEmbeddings } from '@/vector/embeddings.ts';
import type { EmbedType, EmbeddingProvider } from '@/vector/types.ts';

/** A deterministic 768-number vector per text: no model, so a run with it measures nothing but the transport. */
export class FakeEmbeddings implements EmbeddingProvider {
  readonly name = 'fake';
  readonly dimensions = 768;
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => {
      let h = 2166136261;
      for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
      return Array.from({ length: this.dimensions }, (_, i) => (((h + i * 2654435761) >>> 0) / 4294967296) - 0.5);
    });
  }
}

export function hopProvider(upstream?: string, model?: string): EmbeddingProvider {
  return upstream ? new OllamaEmbeddings({ baseUrl: upstream, model }) : new FakeEmbeddings();
}

export function startHopServer(provider: EmbeddingProvider, port = 0): ReturnType<typeof Bun.serve> {
  return Bun.serve({
    hostname: '127.0.0.1', port,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (req.method === 'GET' && path === '/health') return Response.json({ ok: true });
      if (req.method !== 'POST' || path !== '/embed') return Response.json({ error: 'not found' }, { status: 404 });
      const body = await req.json().catch(() => ({})) as { texts?: unknown; type?: EmbedType };
      if (!Array.isArray(body.texts) || !body.texts.every((t) => typeof t === 'string')) {
        return Response.json({ error: 'texts must be an array of strings' }, { status: 400 });
      }
      try {
        return Response.json({ embeddings: await provider.embed(body.texts, body.type), model: provider.name });
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 503 });
      }
    },
  });
}

if (import.meta.main) {
  const argv = Bun.argv.slice(2);
  const flag = (key: string) => { const i = argv.indexOf(`--${key}`); return i < 0 ? undefined : argv[i + 1]; };
  const server = startHopServer(hopProvider(flag('upstream'), flag('model')));
  console.log(`PORT ${server.port}`);
}
