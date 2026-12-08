/** Optional embedding backends: disabled-by-default + remote HTTP (the embedder contract, docs/design/embedder-contract.md). */
import type { EmbedType, EmbeddingProvider } from './types.ts';

export class EmbeddingUnavailableError extends Error {
  readonly fallback = 'fts5';

  constructor(message: string) {
    super(message);
    this.name = 'EmbeddingUnavailableError';
  }
}

export class NoneEmbeddings implements EmbeddingProvider {
  readonly name = 'none';
  readonly dimensions = 1;

  async embed(_texts: string[], _type?: EmbedType): Promise<number[][]> {
    throw new EmbeddingUnavailableError(
      'Embedding backend disabled (ORACLE_EMBEDDER=none); use FTS5 fallback.',
    );
  }
}

export interface RemoteHttpEmbeddingOptions {
  url?: string;
  model?: string;
  dimensions?: number;
  timeoutMs?: number;
  /** Wait before the one retry of a 429/503 answer. Tests pass 0. */
  retryDelayMs?: number;
}

/** What `GET <base>/info` answers. A server without the route (plain Ollama, OpenAI-compatible) gives null. */
export interface EmbedderInfo {
  contract: number;
  models: Array<{ name: string; dimensions: number; maxBatch?: number; maxInputChars?: number }>;
}

/** The service root of an embed URL: `http://host/x/embed` -> `http://host/x`; any other URL -> its origin. */
export function embedderBaseUrl(url: string): string {
  const trimmed = url.replace(/\/+$/, '');
  if (trimmed.endsWith('/embed')) return trimmed.slice(0, -'/embed'.length);
  try { return new URL(trimmed).origin; } catch { return trimmed; }
}

const DEFAULT_REMOTE_DIMENSIONS = 768;
const DEFAULT_REMOTE_TIMEOUT_MS = 15_000;

export class RemoteHttpEmbeddings implements EmbeddingProvider {
  readonly name = 'remote';
  dimensions: number;
  private readonly url: string;
  private readonly model?: string;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;

  constructor(options: RemoteHttpEmbeddingOptions = {}) {
    this.url = options.url
      || process.env.ORACLE_EMBEDDER_URL
      || process.env.ORACLE_REMOTE_EMBEDDING_URL
      || '';
    this.model = options.model || process.env.ORACLE_EMBEDDING_MODEL;
    this.dimensions = positiveInteger(
      options.dimensions ?? Number(process.env.ORACLE_EMBEDDING_DIMENSIONS),
      DEFAULT_REMOTE_DIMENSIONS,
    );
    this.timeoutMs = positiveInteger(
      options.timeoutMs ?? Number(process.env.ORACLE_EMBEDDER_TIMEOUT_MS),
      DEFAULT_REMOTE_TIMEOUT_MS,
    );
    this.retryDelayMs = Math.max(0, options.retryDelayMs ?? 250);
  }

  /** `GET <base>/health`: true on a 2xx answer, false on anything else (never throws). */
  async health(): Promise<boolean> {
    if (!this.url) return false;
    try {
      const res = await fetch(`${embedderBaseUrl(this.url)}/health`, { signal: AbortSignal.timeout(this.timeoutMs) });
      return res.ok;
    } catch { return false; }
  }

  /** `GET <base>/info`: the service's models and dimensions, or null when it has no such route. */
  async info(): Promise<EmbedderInfo | null> {
    if (!this.url) return null;
    try {
      const res = await fetch(`${embedderBaseUrl(this.url)}/info`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(this.timeoutMs) });
      if (!res.ok) return null;
      return parseEmbedderInfo(await res.json());
    } catch { return null; }
  }

  async embed(texts: string[], type?: EmbedType): Promise<number[][]> {
    if (texts.length === 0) return [];
    if (!this.url) {
      throw new EmbeddingUnavailableError('Remote embedder selected but ORACLE_EMBEDDER_URL is unset.');
    }

    try {
      const send = () => fetch(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ texts, input: texts, type, model: this.model }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      let res = await send();
      // 429 and 503 are "try again" in the contract: once. Any other failure is final.
      if (res.status === 429 || res.status === 503) {
        await res.text().catch(() => '');
        if (this.retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
        res = await send();
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

      const vectors = parseRemoteEmbeddingResponse(await res.json(), texts.length);
      if (vectors[0]?.length) this.dimensions = vectors[0].length;
      return vectors;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new EmbeddingUnavailableError(`Remote embedder unavailable: ${msg}. Use FTS5 fallback.`);
    }
  }
}

export function parseRemoteEmbeddingResponse(payload: unknown, expected: number): number[][] {
  const value = record(payload) as {
    embeddings?: unknown;
    embedding?: unknown;
    data?: Array<{ embedding?: unknown; index?: number }>;
  };

  let vectors: unknown;
  if (Array.isArray(value.embeddings)) vectors = value.embeddings;
  else if (Array.isArray(value.data)) {
    vectors = [...value.data]
      .sort((a, b) => dataIndex(a) - dataIndex(b))
      .map((item) => record(item).embedding);
  } else if (Array.isArray(value.embedding)) vectors = [value.embedding];

  if (!Array.isArray(vectors)) throw new Error('missing embeddings array');
  const normalized = vectors.map((vector) => {
    if (!Array.isArray(vector) || vector.length === 0) throw new Error('embedding must be non-empty number[]');
    if (!vector.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      throw new Error('embedding must contain finite numbers');
    }
    return vector as number[];
  });

  if (normalized.length !== expected) {
    throw new Error(`embedding count ${normalized.length} does not match input count ${expected}`);
  }
  return normalized;
}

export function parseEmbedderInfo(payload: unknown): EmbedderInfo | null {
  const value = record(payload);
  if (!Array.isArray(value.models)) return null;
  const models = value.models.flatMap((item) => {
    const model = record(item);
    const dimensions = Number(model.dimensions);
    if (typeof model.name !== 'string' || !model.name || !Number.isInteger(dimensions) || dimensions <= 0) return [];
    const optional = (key: string) => (Number.isInteger(model[key]) && (model[key] as number) > 0 ? { [key]: model[key] as number } : {});
    return [{ name: model.name, dimensions, ...optional('maxBatch'), ...optional('maxInputChars') }];
  });
  if (models.length === 0) return null;
  return { contract: Number.isInteger(value.contract) ? value.contract as number : 1, models };
}

function positiveInteger(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function dataIndex(value: unknown): number {
  const index = record(value).index;
  return typeof index === 'number' && Number.isFinite(index) ? index : 0;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
