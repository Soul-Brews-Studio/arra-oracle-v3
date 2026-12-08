/**
 * A collection that names a registered embedding service (`collections.<key>.embedder.service`, #3123) embeds through
 * a RemoteHttpEmbeddings pointed at that service. A collection without `service` never gets here (factory.ts).
 *
 * Failures are the provider's, not the constructor's, so a missing or disabled service surfaces where every other
 * embedder failure does: embed() throws EmbeddingUnavailableError (search falls back to FTS5) and the identity
 * guard's check refuses at connect time. Both messages name the service.
 *
 * Identity: the service's GET /info dimension for the chosen model is compared with the collection's recorded one,
 * before any vector is written. The identity guard reads it through `resolveDimensions()` (its persisted entry);
 * a `dimensions` set on the collection's embedder block is checked here as well.
 */
import type { EmbeddingProviderSelection } from './embedder-config.ts';
import { embedUrl, getEmbedder, type RegisteredEmbedder } from './embedder-registry.ts';
import { EmbeddingUnavailableError, RemoteHttpEmbeddings, type EmbedderInfo } from './embedding-backends.ts';
import type { EmbedderConfig, EmbedType, EmbeddingProvider } from './types.ts';

export interface ServiceChoice { service: string; collection?: string; model?: string; dimensions?: number }
/** How a service-backed embedder shows up in the runtime status (health): the remote backend, chosen by config. */
export const SERVICE_SELECTION: EmbeddingProviderSelection = { provider: 'remote', source: 'configured', explicit: true };

/** The registered, enabled service, or an Error that names it. */
export function requireService(name: string, collection?: string): RegisteredEmbedder {
  const entry = getEmbedder(name);
  const where = collection ? ` (collection "${collection}")` : '';
  if (!entry) throw new Error(`embedder service "${name}" is not registered${where}: register it with POST /api/vector/embedders/register`);
  if (!entry.enabled) throw new Error(`embedder service "${name}" is disabled${where}: enable it or pick another service`);
  return entry;
}

/** What /info says about `model` (the only model, when none is named). */
export function modelDimension(info: EmbedderInfo | null, model?: string): number | undefined {
  if (!info) return undefined;
  return (model ? info.models.find((item) => item.name === model) : info.models.length === 1 ? info.models[0] : undefined)?.dimensions;
}

export function dimensionMismatch(c: { service: string; model?: string; collection?: string }, reported: number, recorded: number): string {
  return `embedder service "${c.service}" reports ${reported} dimensions for model "${c.model ?? '(default)'}", `
    + `but collection "${c.collection ?? '?'}" records ${recorded}. Vectors of different sizes cannot share a collection: `
    + 'reindex into a new collection or pick another service. Nothing was written.';
}

class ServiceEmbeddings implements EmbeddingProvider {
  readonly name: string;
  private client?: RemoteHttpEmbeddings;
  private problem?: string;
  private model?: string;
  private dimension?: Promise<number | undefined>;

  constructor(private readonly choice: ServiceChoice) {
    this.name = `service:${choice.service}`;
    try {
      const entry = requireService(choice.service, choice.collection);
      this.model = choice.model ?? entry.model;
      this.client = new RemoteHttpEmbeddings({ url: embedUrl(entry.endpoint), model: this.model, dimensions: choice.dimensions });
    } catch (error) {
      this.problem = error instanceof Error ? error.message : String(error);
    }
  }

  get dimensions(): number { return this.client?.dimensions ?? this.choice.dimensions ?? 1; }

  /** The dimension the service reports for this model; undefined when it has no /info. Throws when it disagrees with the collection. */
  resolveDimensions(): Promise<number | undefined> {
    this.dimension ??= this.read().catch((error) => { this.dimension = undefined; throw error; });
    return this.dimension;
  }

  private async read(): Promise<number | undefined> {
    if (!this.client) throw new EmbeddingUnavailableError(`${this.problem}. Use FTS5 fallback.`);
    const reported = modelDimension(await this.client.info(), this.model);
    if (reported === undefined) return this.choice.dimensions;
    const recorded = this.choice.dimensions;
    if (recorded !== undefined && recorded !== reported) {
      throw new EmbeddingUnavailableError(`${dimensionMismatch({ ...this.choice, model: this.model }, reported, recorded)} Use FTS5 fallback.`);
    }
    this.client.dimensions = reported;
    return reported;
  }

  async embed(texts: string[], type?: EmbedType): Promise<number[][]> {
    if (texts.length === 0) return [];
    await this.resolveDimensions();
    return this.client!.embed(texts, type);
  }
}

/** The embedding provider for a collection that names a service. Never throws: see the header. */
export function createServiceEmbedder(choice: ServiceChoice): EmbeddingProvider {
  return new ServiceEmbeddings(choice);
}

/** What factory.ts calls: a service provider when the store config names one, else undefined (the old path, untouched). */
export function serviceEmbedderFor(config: { embeddingService?: string; collectionName?: string; embeddingModel?: string; embeddingDimensions?: number }): EmbeddingProvider | undefined {
  if (!config.embeddingService) return undefined;
  return createServiceEmbedder({ service: config.embeddingService, collection: config.collectionName, model: config.embeddingModel, dimensions: config.embeddingDimensions });
}

/**
 * Choose (or, with '', clear) the service of one collection, checked before anything is saved: the service must be
 * registered and enabled, and its /info dimension must match a dimension the collection already records.
 * Returns the collection's new embedder block; throws with the reason.
 */
export async function selectEmbedderService(key: string, collection: { model: string; embedder?: EmbedderConfig }, service: string): Promise<EmbedderConfig> {
  const { service: _old, ...rest } = collection.embedder ?? {};
  if (!service.trim()) return rest;
  const name = service.trim();
  const entry = requireService(name, key);
  const model = collection.embedder?.model ?? collection.model ?? entry.model;
  const recorded = collection.embedder?.dimensions;
  const reported = modelDimension(await new RemoteHttpEmbeddings({ url: embedUrl(entry.endpoint), timeoutMs: 5_000 }).info(), model);
  if (reported !== undefined && recorded !== undefined && reported !== recorded) throw new Error(dimensionMismatch({ service: name, model, collection: key }, reported, recorded));
  return { ...rest, service: name };
}
