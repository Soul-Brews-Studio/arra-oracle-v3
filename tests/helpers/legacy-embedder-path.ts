/**
 * The provider paths as they were before #3124, frozen: the store factory (`createConfiguredEmbedder` with
 * `vectorStoreConfigFromPreset`) and the health probe each built their provider on their own. The parity tests
 * run the same presets through these and through the shared resolver (src/vector/embedder-resolver.ts) and
 * compare what a provider would call. Do not "fix" this file: it is the reference.
 * One rule changed on purpose (#3461): a collection `endpoint` is no longer read, so the old probe's fallback to it is
 * gone here too. The probe and the store resolve the same URL with or without one.
 */
import { resolveEmbeddingFallbackChain, resolveEmbeddingModel, resolveEmbeddingProviderSelection, resolveEmbeddingProviderType } from '@/vector/embedder-config.ts';
import { createEmbeddingProvider } from '@/vector/embeddings.ts';
import type { EmbeddingModelConfig } from '@/vector/factory.ts';
import type { EmbeddingProvider, EmbeddingProviderType } from '@/vector/types.ts';

/** A collection `endpoint` as an old vector-server.json still spells it, and the same collection without it. */
export const ENDPOINT_PRESET_NAME = 'ollama with a collection endpoint';
export const WITHOUT_ENDPOINT: EmbeddingModelConfig = { collection: 'c', model: 'bge-m3', embedder: { backend: 'ollama' } };

/** Presets that cover every backend core builds, a chain, the legacy `provider` field and a collection `endpoint`. */
export const PRESETS: Record<string, EmbeddingModelConfig> = {
  'ollama default': { collection: 'c', model: 'bge-m3', provider: 'ollama' },
  'ollama url and model': { collection: 'c', model: 'bge-m3', embedder: { backend: 'ollama', url: 'http://ollama.test:11434', model: 'nomic-embed-text' } },
  [ENDPOINT_PRESET_NAME]: { ...WITHOUT_ENDPOINT, endpoint: 'http://proxy.test:9' } as EmbeddingModelConfig,
  'local': { collection: 'c', model: 'bge-m3', embedder: { backend: 'local', url: 'http://local.test:11434' } },
  'remote url and dimensions': { collection: 'c', model: 'm', embedder: { backend: 'remote', url: 'http://remote.test/embed', dimensions: 3 } },
  'ollama then remote (fallback)': { collection: 'c', model: 'bge-m3', embedder: { backend: 'ollama', url: 'http://ollama.test:11434', fallback: 'remote' } },
  'none': { collection: 'c', model: 'm', embedder: { backend: 'none' } },
  'chromadb-internal': { collection: 'c', model: 'm', embedder: { backend: 'chromadb-internal' } },
  'nothing named (environment decides)': { collection: 'c', model: 'bge-m3' },
};

/** createVectorStoreForModel's mapping before #3124. */
function legacyStoreConfig(preset: EmbeddingModelConfig) {
  return {
    embeddingProvider: resolveEmbeddingProviderType((preset.provider as EmbeddingProviderType | undefined) ?? preset.embedder?.backend),
    embeddingModel: preset.embedder?.model || preset.model,
    embeddingUrl: preset.embedder?.url,
    embeddingDimensions: preset.embedder?.dimensions,
    embeddingFallbackChain: preset.embedder?.fallbackChain ?? (preset.embedder?.fallback ? [preset.embedder.fallback] : undefined),
  };
}

/** `createConfiguredEmbedder` before #3124, without the status observer (it only forwards name and dimensions). */
export function legacyStoreProvider(preset: EmbeddingModelConfig): EmbeddingProvider {
  const config = legacyStoreConfig(preset);
  const provider = resolveEmbeddingProviderSelection(config.embeddingProvider ?? (config.embeddingModel ? 'ollama' : undefined)).provider;
  const model = resolveEmbeddingModel(config.embeddingModel);
  const fallbackChain = resolveEmbeddingFallbackChain(config.embeddingFallbackChain) as EmbeddingProviderType[];
  const options = { url: config.embeddingUrl, dimensions: config.embeddingDimensions, fallbackChain };
  return createEmbeddingProvider(provider as EmbeddingProviderType, model, options);
}

/** The provider `probeConfiguredEmbedder` built before #3124 (a preset with no service). */
export function legacyProbeProvider(preset: { provider?: string; model?: string; embedder?: EmbeddingModelConfig['embedder'] }): EmbeddingProvider {
  const embedder = preset.embedder;
  const selection = resolveEmbeddingProviderSelection((preset.provider as EmbeddingProviderType | undefined) ?? embedder?.backend);
  return createEmbeddingProvider(selection.provider as EmbeddingProviderType, resolveEmbeddingModel(embedder?.model ?? preset.model), {
    url: embedder?.url,
    dimensions: embedder?.dimensions,
    fallbackChain: resolveEmbeddingFallbackChain(embedder?.fallbackChain ?? (embedder?.fallback ? [embedder.fallback] : undefined)) as EmbeddingProviderType[],
  });
}

export interface Call { url: string; model?: string }

/**
 * Replace global fetch with a fake that records every call and answers every embedding shape; URLs that match
 * `failing` answer 400 (so a chain moves on). No network. Returns the log and a restore function.
 */
export function fakeFetch(failing?: RegExp) {
  const calls: Call[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    let model: string | undefined;
    try { model = JSON.parse(String(init?.body ?? '{}')).model; } catch { /* not JSON */ }
    calls.push({ url, ...(model && { model }) });
    if (failing?.test(url)) return new Response('refused', { status: 400 });
    const vector = [0.1, 0.2, 0.3];
    return Response.json({ embeddings: [vector], data: [{ embedding: vector, index: 0 }], embedding: { values: vector }, result: { data: [vector] } });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = original; } };
}

/**
 * Build a provider and embed one text with the fake fetch already installed. Returns what the provider is and what it called, or the error it ended with.
 */
export async function observe(build: () => EmbeddingProvider, failing?: RegExp) {
  const fake = fakeFetch(failing);
  try {
    const provider = build();
    const dimensionsBefore = provider.dimensions;
    const result = await provider.embed(['hello'], 'query').then((v) => `vectors:${v.length}`, (error: Error) => `error:${error.message.replace(/\s+/g, ' ').slice(0, 120)}`);
    return { name: provider.name, dimensionsBefore, dimensions: provider.dimensions, calls: fake.calls, result };
  } finally { fake.restore(); }
}

const ENV = ['ORACLE_EMBEDDING_PROVIDER', 'ORACLE_EMBEDDER', 'ORACLE_EMBEDDER_BACKEND', 'EMBEDDER_TYPE', 'ORACLE_EMBEDDING_MODEL', 'ORACLE_EMBEDDER_CHAIN',
  'ORACLE_EMBEDDING_FALLBACK_CHAIN', 'ORACLE_EMBEDDER_URL', 'ORACLE_REMOTE_EMBEDDING_URL', 'OLLAMA_BASE_URL', 'OLLAMA_HOST', 'ORACLE_EMBED_ATTEMPTS', 'ORACLE_EMBED_RETRY_DELAY_MS',
  'ORACLE_OLLAMA_TOKEN', 'OLLAMA_TOKEN'];

/** Set the environment a parity run starts from (one attempt per call); returns the restore function. */
export function parityEnv(extra: Record<string, string> = {}): () => void {
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  for (const name of ENV) delete process.env[name];
  Object.assign(process.env, { ORACLE_EMBED_ATTEMPTS: '1', ORACLE_EMBED_RETRY_DELAY_MS: '1', ...extra });
  return () => { for (const name of ENV) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; } };
}
