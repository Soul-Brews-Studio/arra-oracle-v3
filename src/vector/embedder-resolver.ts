/**
 * The one place a collection's embedding provider is built (#3124).
 *
 * Before this, three callers each turned configuration into a provider on their own: the store factory
 * (`createConfiguredEmbedder`), the health probe (`probeConfiguredEmbedder`) and `src/scripts/index-model.ts`.
 * They now share this module, so a choice made for a collection (a registered service, a backend, a fallback chain)
 * applies the same way when searching, probing and indexing. tests/build/embedder-single-path.test.ts keeps it so:
 * `createEmbeddingProvider(` may be called here, defined in embeddings.ts, and used by the Test provider API only.
 *
 * Order: a collection that names a registered service embeds through it (embedder-service-choice.ts); every other
 * collection takes the backend path with its fallback chain, exactly as before.
 */
import { resolveEmbeddingFallbackChain, resolveEmbeddingModel, resolveEmbeddingProviderSelection, resolveEmbeddingProviderType, type EmbeddingProviderSelection } from './embedder-config.ts';
import { SERVICE_SELECTION, serviceEmbedderFor } from './embedder-service-choice.ts';
import { createEmbeddingProvider, FallbackEmbeddings } from './embeddings.ts';
import { GeminiEmbeddings } from './providers/gemini.ts';
import type { EmbedderConfig, EmbeddingProvider, EmbeddingProviderType } from './types.ts';

/** What decides the provider: the `embedding*` fields of a VectorStoreConfig. */
export interface EmbeddingChoice {
  embeddingProvider?: EmbeddingProviderType;
  embeddingModel?: string;
  embeddingUrl?: string;
  embeddingDimensions?: number;
  embeddingFallbackChain?: EmbeddingProviderType[];
  /** A registered embedding service (embedder-service-choice.ts): provider and url above are not used. */
  embeddingService?: string;
}

/** A collection preset as the factory and the probe see it (EmbeddingModelConfig is a superset). */
export interface EmbeddingPreset {
  model?: string;
  provider?: string;
  embedder?: EmbedderConfig;
}

/**
 * The choice a collection preset makes: its provider, model, url, dimensions, chain, service. A caller that already
 * resolved the preset's provider passes it, so an unknown provider name warns once.
 */
export function embeddingChoiceFromPreset(
  preset: EmbeddingPreset,
  provider = resolveEmbeddingProviderType((preset.provider as EmbeddingProviderType | undefined) ?? preset.embedder?.backend),
): EmbeddingChoice {
  const embedder = preset.embedder;
  return {
    embeddingProvider: provider,
    embeddingModel: embedder?.model || preset.model,
    embeddingUrl: embedder?.url,
    embeddingDimensions: embedder?.dimensions,
    ...(embedder?.service && { embeddingService: embedder.service }),
    embeddingFallbackChain: embedder?.fallbackChain ?? (embedder?.fallback ? [embedder.fallback] : undefined),
  };
}

/** How the choice shows up in the runtime status (health): a service is the remote backend, chosen by config. */
export function embeddingSelection(choice: EmbeddingChoice): EmbeddingProviderSelection {
  if (choice.embeddingService) return SERVICE_SELECTION;
  return resolveEmbeddingProviderSelection(choice.embeddingProvider ?? (choice.embeddingModel ? 'ollama' : undefined));
}

/**
 * The provider for a choice, not yet observed by the runtime status. `collection` only names the collection in errors;
 * a caller that already holds the choice's `selection` passes it, so an unknown provider name warns once.
 */
export function resolveEmbedder(choice: EmbeddingChoice, collection?: string, selection = embeddingSelection(choice)): EmbeddingProvider {
  const viaService = serviceEmbedderFor({ ...choice, collectionName: collection });
  if (viaService) return viaService;
  const provider = selection.provider;
  const model = resolveEmbeddingModel(choice.embeddingModel);
  const fallbackChain = resolveEmbeddingFallbackChain(choice.embeddingFallbackChain);
  const chain = [provider, ...fallbackChain].filter((item, index, all) =>
    item !== 'none' && all.indexOf(item) === index
  );
  if (chain.length > 1 && chain.includes('gemini')) {
    const singleOptions = { url: choice.embeddingUrl, dimensions: choice.embeddingDimensions };
    return new FallbackEmbeddings(chain.map((item) => item === 'gemini'
      ? new GeminiEmbeddings({ model })
      : createEmbeddingProvider(item, model, singleOptions)));
  }
  if (provider === 'gemini' && fallbackChain.length === 0) return new GeminiEmbeddings({ model });
  return createEmbeddingProvider(provider, model, { url: choice.embeddingUrl, dimensions: choice.embeddingDimensions, fallbackChain });
}

/**
 * An Ollama-shaped server at `url`, for the extra embedders of `index-model.ts --also`. Neither the
 * ORACLE_EMBEDDING_MODEL variable nor a fallback chain applies to it: it is one more worker on the same job.
 */
export function resolveEndpointEmbedder(url: string | undefined, model: string | undefined, dimensions?: number): EmbeddingProvider {
  return createEmbeddingProvider('ollama', model, { url, dimensions });
}
