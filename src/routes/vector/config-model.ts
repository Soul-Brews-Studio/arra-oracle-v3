/** What the /api/vector/config routes share: body schemas and the config response. */
import { t } from 'elysia';
import { LOCAL_VECTOR_ENGINES, activeVectorEngine, type VectorServerConfig } from '@/vector/config.ts';
import { resolveVectorBackend } from '@/vector/backend-resolution.ts';
import { inspectCollection, vectorConfigState } from './config-api-utils.ts';

/** Any string: whether it names an engine is answered per request (`isKnownVectorEngine`: built-ins and the plugins registered now), 400 from the handler. */
const adapterSchema = t.String({ minLength: 1 });

export const updateSchema = t.Object({
  adapter: t.Optional(adapterSchema),
  model: t.Optional(t.String()),
  provider: t.Optional(t.String()),
  service: t.Optional(t.String()),
  endpoint: t.Optional(t.String()),
  enabled: t.Optional(t.Boolean()),
  primary: t.Optional(t.Boolean()),
  embedder: t.Optional(t.Any()),
  /** Name of a registered embedding service for this collection ('' clears it); checked before saving. */
  embedderService: t.Optional(t.String()),
  /** Name of a registered embedding service that embeds this collection's QUERIES ('' clears); same model and dimensions only. */
  queryEmbedderService: t.Optional(t.String()),
});

export const createSchema = t.Object({
  collection: t.Optional(t.String()),
  adapter: t.Optional(adapterSchema),
  model: t.String({ minLength: 1 }),
  provider: t.Optional(t.String()),
  service: t.Optional(t.String()),
  endpoint: t.Optional(t.String()),
  enabled: t.Optional(t.Boolean()),
  primary: t.Optional(t.Boolean()),
  embedder: t.Optional(t.Any()),
});

export const configPatchKeys = new Set([
  'version', 'host', 'port', 'collections', 'dataPath', 'engine',
  'embedder', 'embeddingEndpoint', 'enabled', 'fanout', 'storage', 'proxy', 'vectorProxyUrl',
]);

export const configPatchSchema = t.Object({
  version: t.Optional(t.Union([t.Literal('1'), t.Literal('1.0'), t.Literal('2'), t.Literal('2.0'), t.Literal('legacy')])),
  host: t.Optional(t.String()),
  port: t.Optional(t.Number()),
  collections: t.Optional(t.Record(t.String(), t.Unknown())),
  dataPath: t.Optional(t.String()),
  engine: t.Optional(t.Union([t.Literal('lancedb'), t.Literal('sqlite-vec')])),
  embedder: t.Optional(t.Any()),
  embeddingEndpoint: t.Optional(t.String()),
  enabled: t.Optional(t.Boolean()),
  fanout: t.Optional(t.Any()),
  storage: t.Optional(t.Record(t.String(), t.Unknown())),
  proxy: t.Optional(t.Array(t.Unknown())),
  vectorProxyUrl: t.Optional(t.String()),
}, { additionalProperties: true });

export async function readCollectionHealth(config: VectorServerConfig) {
  const inspectOptions = { ignoreGlobalDisabled: config.version.startsWith('2') };
  return Promise.all(Object.entries(config.collections).map(([key, col]) => (
    inspectCollection(key, col, config, inspectOptions)
  )));
}

export function configResponse(
  source: 'file' | 'defaults',
  config: VectorServerConfig,
  collections: Awaited<ReturnType<typeof readCollectionHealth>>,
) {
  const engine = activeVectorEngine(config);
  return {
    source,
    enabled: config.enabled === true,
    engine,
    state: vectorConfigState(config, collections),
    options: {
      localEngines: LOCAL_VECTOR_ENGINES,
      embeddingProviders: ['ollama', 'chromadb-internal'],
    },
    resolution: resolveVectorBackend(config, source),
    config,
    embedders: Object.entries(config.embedders ?? {}).map(([name, entry]) => ({ name, ...entry })),
    collections,
    doc_counts: Object.fromEntries(collections.map((col) => [col.key, col.count])),
    health: Object.fromEntries(collections.map((col) => [col.key, {
      ok: col.ok,
      status: col.status,
      collection: col.collection,
      adapter: col.adapter,
      model: col.model,
      enabled: col.enabled,
      ...(col.error && { error: col.error }),
    }])),
    checked_at: new Date().toISOString(),
  };
}

export const collectionParams = () => t.Object({ collection: t.String({ minLength: 1 }) });
