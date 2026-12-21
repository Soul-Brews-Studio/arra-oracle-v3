import path from 'node:path';
import { isMovedEmbedder } from './embedder-moved.ts';
import type { EmbedderConfig } from './types.ts';
import type { VectorCollectionConfig, VectorModelRegistryEntry, VectorServerConfig } from './config-types.ts';

function embedderFor(config: VectorServerConfig, col: VectorCollectionConfig): EmbedderConfig | undefined {
  const generated = col.embedder?.backend === 'ollama' && col.embedder.model === col.model && col.provider === 'ollama';
  const merged = config.embedder && generated ? { ...col.embedder, ...config.embedder }
    : config.embedder || col.embedder ? { ...config.embedder, ...col.embedder } : undefined;
  const primary = col.embedder && !generated
    ? col.embedder.backend ?? col.embedder.default ?? config.embedder?.backend ?? config.embedder?.default
    : config.embedder?.backend ?? config.embedder?.default ?? col.embedder?.backend ?? col.embedder?.default;
  if (merged) return { ...merged, backend: primary ?? 'none', model: merged.model ?? col.model };
  const provider = col.provider.toLowerCase();
  if (provider === 'ollama') return { backend: 'ollama', model: col.model };
  if (provider === 'local') return { backend: 'local', model: col.model };
  if (isMovedEmbedder(provider)) return { backend: provider, model: col.model }; // left core: the name is kept, the resolver answers for it
  if (provider === 'remote') return { backend: 'remote', model: col.model };
  if (provider === 'none') return { backend: 'none' };
  return undefined;
}

export function resolveServiceEndpoint(config: VectorServerConfig, serviceName?: string): string | undefined {
  if (!serviceName) return undefined;
  const svc = config.storage?.services[serviceName];
  return svc?.type === 'proxy' ? svc.endpoint : undefined;
}

export function configToModels(config: VectorServerConfig): Record<string, VectorModelRegistryEntry> {
  const out: Record<string, VectorModelRegistryEntry> = {};
  for (const [key, col] of Object.entries(config.collections)) {
    if (col.enabled === false) continue;
    out[key] = {
      collection: col.collection,
      model: col.model,
      adapter: col.adapter || 'lancedb',
      provider: col.provider,
      service: col.service,
      endpoint: col.endpoint || resolveServiceEndpoint(config, col.service),
      pythonVersion: col.pythonVersion,
      qdrantUrl: col.qdrantUrl,
      qdrantApiKey: col.qdrantApiKey,
      dataPath: dataPathFor(config, col),
      embedder: embedderFor(config, col),
    };
  }
  return out;
}

/**
 * A collection's store path. The top-level dataPath belongs to the config's default engine, so a
 * collection on another local engine must not inherit it: a LanceDB collection under the sqlite-vec
 * default wrote its tables into a DIRECTORY named vectors.db, and the server then refused to start
 * ("ORACLE_VECTOR_DB_PATH must be a file path"). Both defaults live side by side in the data dir.
 */
function dataPathFor(config: VectorServerConfig, col: VectorCollectionConfig): string | undefined {
  if (col.dataPath) return col.dataPath;
  const inherited = config.dataPath || undefined;
  if (!inherited) return undefined;
  const adapter = col.adapter || 'lancedb';
  const isSqliteFile = inherited.endsWith('.db');
  if (adapter === 'lancedb' && isSqliteFile) return path.join(path.dirname(inherited), 'lancedb');
  if (adapter === 'sqlite-vec' && !isSqliteFile) return path.join(path.dirname(inherited), 'vectors.db');
  return inherited;
}
