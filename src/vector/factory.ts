import { VECTORS_DB_PATH, LANCEDB_DIR } from '../config.ts';
import { COLLECTION_NAME } from '../const.ts';
import type { VectorStoreAdapter } from './adapter.ts';
import type { EmbedderConfig, VectorDBType, EmbeddingProvider } from './types.ts';
import { SqliteVecAdapter } from './adapters/sqlite-vec.ts';
import { LanceDBAdapter } from './adapters/lancedb.ts';
import { ProxyVectorAdapter } from './adapters/proxy.ts';
import { requireVectorProxyContract } from './proxy-contract.ts';
import { observeEmbeddingProvider, resolveEmbeddingModel } from './embedder-config.ts';
import { embeddingChoiceFromPreset, embeddingSelection, resolveEmbedder, type EmbeddingChoice } from './embedder-resolver.ts';
import { type loadVectorConfig, resolveServiceEndpoint, configToModels, fallbackCollectionsFor, generateDefaultConfig } from './config.ts';
import { loadActiveVectorConfig, primaryModelKey } from './primary-model.ts';
import { currentTenantId, runWithTenant, tenantDataPath } from '../middleware/tenant.ts';
import { withEmbedderIdentityGuard } from './embedder-identity.ts';
import { guardSharedEmbedder, guardSharedStore } from './shared-vector-guard.ts';
import { DEFAULT_SAFE_VECTOR_ENGINE } from '../config/defaults.ts';
import { getVectorEngine, registeredVectorEngineNames } from './engine-registry.ts';
import { BUILTIN_VECTOR_ENGINES } from './engine-names.ts';
import { unknownVectorEngineMessage } from './engine-moved.ts';

export type { VectorStoreAdapter } from './adapter.ts';
export interface VectorStoreConfig extends EmbeddingChoice {
  type?: VectorDBType;
  collectionName?: string;
  dataPath?: string;
  pythonVersion?: string;
  qdrantUrl?: string; qdrantApiKey?: string;
  cfAccountId?: string; cfApiToken?: string;
  proxyEndpoint?: string;
}
export interface EmbeddingModelConfig {
  collection: string; model: string; adapter?: VectorDBType; dataPath?: string; embedder?: EmbedderConfig;
  provider?: string; endpoint?: string; pythonVersion?: string; qdrantUrl?: string; qdrantApiKey?: string;
  cfAccountId?: string; cfApiToken?: string;
}
function createConfiguredEmbedder(config: VectorStoreConfig) {
  const selection = embeddingSelection(config);
  return guardSharedEmbedder(observeEmbeddingProvider(resolveEmbedder(config, config.collectionName, selection), selection)); // refused before the embedder is asked, so a refusal is not counted as an embedder failure
}
/** The shared store. Every one is made here, and every one refuses a private space (shared-vector-guard.ts, #3436). */
export function createVectorStore(config: VectorStoreConfig = {}): VectorStoreAdapter { return guardSharedStore(buildVectorStore(config)); }
function buildVectorStore(config: VectorStoreConfig): VectorStoreAdapter {
  const type = (clean(config.type) || clean(process.env.ORACLE_VECTOR_DB) || DEFAULT_SAFE_VECTOR_ENGINE).toLowerCase() as VectorDBType;
  const collectionName = clean(config.collectionName) || COLLECTION_NAME;
  const registered = getVectorEngine(type); // a plugin's `vectorEngines` entry (engine-registry.ts); the built-ins stay in the switch
  if (registered) { // guarded like a built-in: a collection written with model A is not queried with model B (#3143)
    const embedder = createConfiguredEmbedder(config);
    return guardVectorStore(registered.create({ name: type, collectionName, config: { ...config, type } }), type, collectionName, embedder, clean(config.proxyEndpoint), config.embeddingModel);
  }
  switch (type) {
    case 'sqlite-vec': {
      const dbPath = tenantDataPath(clean(config.dataPath) || clean(process.env.ORACLE_VECTOR_DB_PATH) || VECTORS_DB_PATH);
      const embedder = createConfiguredEmbedder(config);
      return guardVectorStore(new SqliteVecAdapter(collectionName, dbPath, embedder), type, collectionName, embedder, dbPath, config.embeddingModel);
    }
    case 'lancedb': {
      const dbPath = tenantDataPath(clean(config.dataPath) || clean(process.env.ORACLE_VECTOR_DB_PATH) || LANCEDB_DIR);
      const embedder = createConfiguredEmbedder(config);
      return guardVectorStore(new LanceDBAdapter(collectionName, dbPath, embedder), type, collectionName, embedder, dbPath, config.embeddingModel);
    }
    case 'proxy': {
      const contract = requireVectorProxyContract({
        endpoint: config.proxyEndpoint,
        collectionName,
        backend: config.type,
      });
      return new ProxyVectorAdapter(collectionName, contract.baseUrl, contract.timeoutMs);
    }
    default:
      throw new Error(unknownVectorEngineMessage(type, [...BUILTIN_VECTOR_ENGINES, ...registeredVectorEngineNames()]));
  }
}
function guardVectorStore<T extends VectorStoreAdapter>(
  store: T, adapterName: VectorDBType, collectionName: string, embedder: EmbeddingProvider,
  storagePath?: string, modelName?: string,
): T {
  return withEmbedderIdentityGuard(store, {
    adapterName,
    collectionName,
    embedder,
    modelName: resolveEmbeddingModel(modelName),
    storagePath,
  });
}
export function getEmbeddingModels(
  cfg: ReturnType<typeof loadVectorConfig> = loadActiveVectorConfig(),
): Record<string, EmbeddingModelConfig> {
  const fallbackFromFallbackCollections = cfg ? fallbackCollectionsFor(cfg) : [];
  if (cfg && Object.keys(cfg.collections).length > 0) return configToModels(cfg);
  if (cfg && fallbackFromFallbackCollections.length > 0) {
    const modelMap: Record<string, EmbeddingModelConfig> = {};
    for (const col of fallbackFromFallbackCollections) {
      const serviceName = col.service;
      const storageService = serviceName ? cfg.storage?.services[serviceName] : undefined;
      modelMap[col.collection] = {
        collection: col.collection,
        model: col.model,
        adapter: storageService?.type === 'proxy' ? 'proxy' : col.adapter,
        endpoint: resolveServiceEndpoint(cfg, serviceName),
      };
    }
    return modelMap;
  }
  if (cfg) return configToModels(cfg);
  return configToModels(generateDefaultConfig());
}
export const EMBEDDING_MODELS = new Proxy({} as Record<string, EmbeddingModelConfig>, {
  get(_, prop: string) { return getEmbeddingModels()[prop]; },
  has(_, prop: string) { return prop in getEmbeddingModels(); },
  ownKeys() { return Object.keys(getEmbeddingModels()); },
  getOwnPropertyDescriptor(_, prop: string) {
    const models = getEmbeddingModels();
    if (prop in models) return { configurable: true, enumerable: true, value: models[prop] };
    return undefined;
  },
});
const modelStoreCache = new Map<string, VectorStoreAdapter>();
const connectPromises = new Map<string, Promise<void>>();
// Entity-sidecar stores used by search, one per collection (+ data path). Search
// used to open and drop a fresh LanceDB connection per query (BL-503).
const entityStoreCache = new Map<string, VectorStoreAdapter>();
function resolveModelKey(model: string | undefined, models: Record<string, EmbeddingModelConfig>): string {
  const key = model && models[model] ? model : Object.keys(models).length ? primaryModelKey(models) : undefined;
  if (!key) throw new Error('No embedding models configured');
  return key;
}
export function createVectorStoreForModel(preset: EmbeddingModelConfig): VectorStoreAdapter { return createVectorStore(vectorStoreConfigFromPreset(preset)); }
/** The embedder `createVectorStoreForModel` would give its store, for callers that embed ahead. */
export const createEmbedderForModel = (preset: EmbeddingModelConfig): EmbeddingProvider => createConfiguredEmbedder(vectorStoreConfigFromPreset(preset));
function vectorStoreConfigFromPreset(preset: EmbeddingModelConfig): VectorStoreConfig {
  return {
    type: preset.adapter || 'lancedb',
    collectionName: preset.collection,
    ...embeddingChoiceFromPreset(preset),
    proxyEndpoint: preset.endpoint,
    ...(preset.dataPath && { dataPath: preset.dataPath }),
    ...(preset.pythonVersion && { pythonVersion: preset.pythonVersion }),
    ...(preset.qdrantUrl && { qdrantUrl: preset.qdrantUrl }),
    ...(preset.qdrantApiKey && { qdrantApiKey: preset.qdrantApiKey }),
    ...(preset.cfAccountId && { cfAccountId: preset.cfAccountId }),
    ...(preset.cfApiToken && { cfApiToken: preset.cfApiToken }),
  };
}
export function getVectorStoreConfigByModel(
  model?: string,
  models = getEmbeddingModels(),
): VectorStoreConfig {
  const key = resolveModelKey(model, models);
  return vectorStoreConfigFromPreset(models[key]);
}
export function getVectorStoreByModel(
  model?: string,
  models = getEmbeddingModels(),
  connectStore: (store: VectorStoreAdapter) => Promise<void> = (store) => store.connect(),
): VectorStoreAdapter {
  const key = resolveModelKey(model, models);
  let store = modelStoreCache.get(key);
  if (!store) {
    const preset = models[key];
    // One store per collection for every caller, so it is opened outside any tenant: tenantDataPath would otherwise put the
    // shared store under whichever tenant's request touched it first. Embeddings are keyed by doc id in this one store
    // (the indexer worker has no tenant); a tenant's search checks the hit ids against oracle_documents.tenant_id.
    store = runWithTenant(undefined, () => createVectorStoreForModel(preset));
    modelStoreCache.set(key, store);
    const newStore = store;
    connectPromises.set(key, Promise.resolve().then(() => connectStore(newStore)).catch(e =>
      console.warn(`[VectorRegistry] Failed to connect ${key}:`, e instanceof Error ? e.message : String(e))
    ));
  }
  return store;
}
export async function ensureVectorStoreConnected(
  model?: string,
  models = getEmbeddingModels(),
): Promise<VectorStoreAdapter> {
  const key = resolveModelKey(model, models);
  const store = getVectorStoreByModel(model, models);
  const pending = connectPromises.get(key);
  if (pending) await pending;
  return store;
}
/**
 * Cached store for an entity-sidecar preset (the caller passes the entity
 * collection name). Closed and dropped by closeCachedVectorStores, like the
 * model stores.
 */
export function getEntityStoreForPreset(preset: EmbeddingModelConfig): VectorStoreAdapter {
  // The store's path is tenant-scoped (tenantDataPath), so the tenant is part of the key.
  const key = `${currentTenantId() ?? ''}::${preset.dataPath ?? ''}::${preset.collection}`;
  let store = entityStoreCache.get(key);
  if (!store) {
    store = createVectorStoreForModel(preset);
    entityStoreCache.set(key, store);
  }
  return store;
}
export async function closeCachedVectorStores(): Promise<void> {
  const stores = [...modelStoreCache.values(), ...entityStoreCache.values()];
  modelStoreCache.clear(); connectPromises.clear(); entityStoreCache.clear();
  await Promise.all(stores.map((store) => store.close().catch((e) =>
    console.warn(`[VectorRegistry] Failed to close ${store.name}:`, e instanceof Error ? e.message : String(e))
  )));
}
export async function reloadCachedVectorStores(
  models = getEmbeddingModels(),
  connectStore: (store: VectorStoreAdapter) => Promise<void> = (store) => store.connect(),
): Promise<{ reloaded: number }> {
  const keys = [...modelStoreCache.keys()];
  await closeCachedVectorStores();
  const reloadKeys = keys.filter((key) => key in models);
  await Promise.all(reloadKeys.map(async (key) => {
    const store = getVectorStoreByModel(key, models, connectStore);
    const pending = connectPromises.get(key);
    if (pending) await pending;
    return store;
  }));
  return { reloaded: reloadKeys.length };
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}
