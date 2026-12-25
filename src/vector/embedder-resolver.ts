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
 * collection takes the backend path with its fallback chain, exactly as before. A name that left core (#3125,
 * embedder-moved.ts) is its plugin's service when the plugin is installed, and is refused by name when it is not.
 */
import { resolveEmbeddingFallbackChain, resolveEmbeddingModel, resolveEmbeddingProviderSelection, resolveEmbeddingProviderType, type EmbeddingProviderSelection } from './embedder-config.ts';
import { isMovedEmbedder, movedEmbedderMessage, type EmbedderName } from './embedder-moved.ts';
import { movedEmbedderService, movedFallbackSkipped } from './embedder-moved-service.ts';
import { SERVICE_SELECTION, serviceEmbedderFor } from './embedder-service-choice.ts';
import { EmbeddingUnavailableError } from './embedding-backends.ts';
import { withQueryEmbedder } from './query-embedder-split.ts';
import { createEmbeddingProvider, FallbackEmbeddings } from './embeddings.ts';
import type { EmbedderConfig, EmbeddingProvider, EmbeddingProviderType } from './types.ts';

/** What decides the provider: the `embedding*` fields of a VectorStoreConfig. */
export interface EmbeddingChoice {
  embeddingProvider?: EmbedderName;
  embeddingModel?: string;
  embeddingUrl?: string;
  embeddingDimensions?: number;
  embeddingFallbackChain?: EmbedderName[];
  /** A registered embedding service (embedder-service-choice.ts): provider and url above are not used. */
  embeddingService?: string;
  /** A registered service that embeds QUERIES only (query-embedder-split.ts); passages keep the provider above. */
  embeddingQueryService?: string;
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
    ...(embedder?.queryService && { embeddingQueryService: embedder.queryService }),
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
  const documents = resolveDocumentEmbedder(choice, collection, selection);
  if (!choice.embeddingQueryService) return documents;
  return withQueryEmbedder(documents, {
    queryService: choice.embeddingQueryService, collection,
    model: resolveEmbeddingModel(choice.embeddingModel), dimensions: choice.embeddingDimensions,
  });
}

/** The collection's own embedder: what embeds its documents, and its queries too unless a query service is named. */
function resolveDocumentEmbedder(choice: EmbeddingChoice, collection: string | undefined, selection: EmbeddingProviderSelection): EmbeddingProvider {
  const viaService = serviceEmbedderFor({ ...choice, collectionName: collection });
  if (viaService) return viaService;
  const provider = selection.provider;
  const model = resolveEmbeddingModel(choice.embeddingModel);
  const fallbackChain = resolveEmbeddingFallbackChain(choice.embeddingFallbackChain);
  const options = { url: choice.embeddingUrl, dimensions: choice.embeddingDimensions };
  const built = fallbackChain.filter((item): item is EmbeddingProviderType => !isMovedEmbedder(item));
  if (!isMovedEmbedder(provider) && built.length === fallbackChain.length) {
    return createEmbeddingProvider(provider, model, { ...options, fallbackChain: built });
  }

  // A name that left core. Installed plugin: its service takes the name's place in the chain. Not installed: the
  // collection's own provider is refused by name and nothing is tried in its place (another model's vectors must not
  // answer for this collection); a fallback is left out of the chain, said once.
  const where = (environment: boolean) => (environment ? 'the environment' : 'the vector config');
  const links: EmbeddingProvider[] = [];
  for (const name of [provider, ...fallbackChain].filter((item, index, all) => item !== 'none' && all.indexOf(item) === index)) {
    if (!isMovedEmbedder(name)) { links.push(createEmbeddingProvider(name, model, options)); continue; }
    const namedBy = where(name === provider ? selection.source === 'env' || selection.source === 'legacy-env' : !choice.embeddingFallbackChain?.length);
    const service = movedEmbedderService(name, { collection, model, dimensions: choice.embeddingDimensions, namedBy });
    if (service) links.push(service);
    else if (name === provider) throw new EmbeddingUnavailableError(movedEmbedderMessage(name));
    else movedFallbackSkipped(name);
  }
  if (links.length > 1) return new FallbackEmbeddings(links);
  return provider === 'none' ? createEmbeddingProvider('none') : links[0]; // 'none' with one fallback was never a chain (createEmbeddingProvider)
}

/**
 * An Ollama-shaped server at `url`, for the extra embedders of `index-model.ts --also`. Neither the
 * ORACLE_EMBEDDING_MODEL variable nor a fallback chain applies to it: it is one more worker on the same job.
 */
export function resolveEndpointEmbedder(url: string | undefined, model: string | undefined, dimensions?: number): EmbeddingProvider {
  return createEmbeddingProvider('ollama', model, { url, dimensions });
}
