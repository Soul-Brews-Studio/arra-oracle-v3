/**
 * A collection may embed its QUERIES through a second registered service (`collections.<key>.embedder.queryService`,
 * #3178): documents go through the collection's own embedder (a big remote box), queries through another one that
 * serves the same model (a local box), so a search never waits on the far box. Unset = nothing here runs.
 *
 * The two sides must be interchangeable: same model, same dimensions. That is checked twice:
 * - when the setting is saved (`selectQueryEmbedderService`): the query service must answer GET /info listing the
 *   collection's model, at the dimension the document side has (its service's /info, else the recorded
 *   `embedder.dimensions`, else the model's known size). Anything else is refused and nothing is written.
 * - at run time (`SplitEmbeddings.resolveDimensions`, read by the identity guard): when both sides report a size and
 *   the sizes differ, the store refuses to connect, as for any other embedder mismatch.
 */
import { embedderIdentity, identityDifference } from './embedder-identity.ts';
import { embedUrl } from './embedder-registry.ts';
import { createServiceEmbedder, modelDimension, requireService } from './embedder-service-choice.ts';
import { EmbeddingUnavailableError, RemoteHttpEmbeddings } from './embedding-backends.ts';
import { KNOWN_DIMS } from './known-dims.ts';
import type { EmbedderConfig, EmbedType, EmbeddingProvider } from './types.ts';

/** Passages (and an untyped embed) go to `documents`; a query goes to `queries`. */
export class SplitEmbeddings implements EmbeddingProvider {
  private known?: number;

  constructor(
    private readonly documents: EmbeddingProvider,
    private readonly queries: EmbeddingProvider,
    private readonly collection = '?',
    private readonly model?: string,
  ) {}

  /** The document side names the store, so the identity a collection records does not change when queries move. */
  get name(): string { return this.documents.name; }
  get dimensions(): number { return this.known ?? this.documents.dimensions; }

  async resolveDimensions(): Promise<number | undefined> {
    const documents = await this.documents.resolveDimensions?.();
    const queries = await this.queries.resolveDimensions?.();
    if (documents !== undefined && queries !== undefined && documents !== queries) {
      const model = embedderIdentity(this.documents, this.model).model_name;
      const problem = identityDifference(this.collection, { model_name: model, dimension: documents }, { model_name: model, dimension: queries });
      throw new EmbeddingUnavailableError(`${problem} Use FTS5 fallback.`);
    }
    this.known = documents ?? queries;
    return this.known;
  }

  embed(texts: string[], type?: EmbedType): Promise<number[][]> {
    return type === 'query' ? this.queries.embed(texts, type) : this.documents.embed(texts, type);
  }
}

/** The collection's embedder with its queries split off, or the document embedder itself when no query service is named. */
export function withQueryEmbedder(
  documents: EmbeddingProvider,
  choice: { queryService?: string; collection?: string; model?: string; dimensions?: number },
): EmbeddingProvider {
  if (!choice.queryService) return documents;
  const queries = createServiceEmbedder({ service: choice.queryService, collection: choice.collection, model: choice.model, dimensions: choice.dimensions });
  return new SplitEmbeddings(documents, queries, choice.collection, choice.model);
}

const infoOf = (endpoint: string) => new RemoteHttpEmbeddings({ url: embedUrl(endpoint), timeoutMs: 5_000 }).info();

/**
 * Choose (or, with '', clear) the service that embeds a collection's queries, checked before anything is saved.
 * Returns the collection's new embedder block; throws with the reason.
 */
export async function selectQueryEmbedderService(
  key: string,
  collection: { model: string; embedder?: EmbedderConfig },
  service: string,
): Promise<EmbedderConfig> {
  const { queryService: _old, ...rest } = collection.embedder ?? {};
  const name = service.trim();
  if (!name) return rest;
  const entry = requireService(name, key);
  const documentService = rest.service ? requireService(rest.service, key) : undefined;
  const model = rest.model || collection.model || documentService?.model;
  if (!model) throw new Error(`collection "${key}" names no model, so a query embedder cannot be matched to it`);

  const info = await infoOf(entry.endpoint);
  if (!info) {
    throw new Error(`query embedder service "${name}" did not answer GET /info: it must report model "${model}" and its dimensions `
      + `before it embeds the queries of collection "${key}". Nothing was written.`);
  }
  const queries = modelDimension(info, model);
  if (queries === undefined) {
    throw new Error(`query embedder service "${name}" serves ${info.models.map((m) => `"${m.name}"`).join(', ') || 'no models'}, `
      + `not "${model}" that collection "${key}" embeds its documents with. Nothing was written.`);
  }

  const reported = documentService ? modelDimension(await infoOf(documentService.endpoint), model) : undefined;
  const sides = [reported, rest.dimensions].filter((value): value is number => value !== undefined);
  if (!sides.length && KNOWN_DIMS[model] !== undefined) sides.push(KNOWN_DIMS[model]);
  if (!sides.length) {
    throw new Error(`the document side of collection "${key}" reports no dimension for "${model}": `
      + 'set embedder.dimensions on the collection (or bring its embedding service up) before splitting its queries off. Nothing was written.');
  }
  for (const documents of sides) {
    const problem = identityDifference(key, { model_name: model, dimension: documents }, { model_name: model, dimension: queries });
    if (problem) throw new Error(`${problem} Nothing was written.`);
  }
  return { ...rest, queryService: name };
}
