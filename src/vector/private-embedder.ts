/**
 * The embedder of a private space's own store (#3436): one server on this machine and nothing else. No fallback chain, no
 * query service, no token, no redirect. The shared embedder (embedder-resolver.ts) can be pointed at another machine in
 * the vector config, and refuses a private space anyway (shared-vector-guard.ts).
 *
 * An error never carries the server's answer: it may repeat the text that was sent.
 */
import { embedTaskText } from './embed-task-text.ts';
import { loopbackOrigin, PRIVATE_VECTOR_DIMS } from './private-vector-space.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';
import type { EmbeddingProvider, EmbedType } from './types.ts';

const BATCH = 16;
const TIMEOUT_MS = 10_000;

export class PrivateEmbedder implements EmbeddingProvider {
  readonly name = 'private-local';
  readonly dimensions = PRIVATE_VECTOR_DIMS;
  private readonly origin: string;

  constructor(url: string, private readonly model: string, private readonly timeoutMs = TIMEOUT_MS) {
    const origin = loopbackOrigin(url);
    if (!origin) throw new VectorStoreUnavailable('the private embedder is not a loopback address');
    this.origin = origin;
  }

  async embed(texts: string[], type?: EmbedType): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      vectors.push(...await this.batch(texts.slice(i, i + BATCH).map((text) => embedTaskText(this.model, text, type))));
    }
    return vectors;
  }

  private async batch(input: string[]): Promise<number[][]> {
    const answer = await this.ask(input);
    const vectors = (answer as { embeddings?: unknown } | null)?.embeddings;
    if (!Array.isArray(vectors) || vectors.length !== input.length) throw new VectorStoreUnavailable('the private embedder gave no usable answer');
    const right = (v: unknown) => Array.isArray(v) && v.length === PRIVATE_VECTOR_DIMS && v.every(Number.isFinite);
    if (!vectors.every(right)) throw new VectorStoreUnavailable(`the private embedder did not answer with ${PRIVATE_VECTOR_DIMS} dimensions`);
    return vectors as number[][];
  }

  private async ask(input: string[]): Promise<unknown> {
    let status = 0;
    try {
      const response = await fetch(`${this.origin}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.model, input }),
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      status = response.status;
      if (response.ok) return await response.json();
      await response.body?.cancel();
    } catch { /* one plain error below, without the cause */ }
    throw new VectorStoreUnavailable(`the private embedder did not answer${status ? ` (${status})` : ''}`);
  }
}
