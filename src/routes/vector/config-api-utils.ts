import fs from 'fs';
import { runWithTenant } from '@/middleware/tenant.ts';
import path from 'path';
import {
  configPath,
  configToModels,
  generateDefaultConfig,
  loadVectorConfig,
  writeVectorConfig,
  type VectorCollectionConfig,
  type VectorServerConfig,
} from '@/vector/config.ts';
import { createVectorStoreForModel } from '@/vector/factory.ts';
import { localNativeVectorDisabledReason, localVectorIndexMissingReason } from '@/vector/cpu-capabilities.ts';
import type { VectorDBType } from '@/vector/types.ts';
import { unknownVectorEngineProblem } from '@/vector/engine-registry.ts';
import { movedEmbedderWarning } from '@/vector/embedder-moved-service.ts';
import { withYieldingTimeout } from '@/util/yielding-timeout.ts';
import { spaceVectorCount } from '@/vector/space-count.ts';

export type CollectionUpdate = Partial<Pick<VectorCollectionConfig,
  'adapter' | 'model' | 'provider' | 'service' | 'endpoint' | 'enabled' | 'primary' | 'embedder'
>>;
export type CollectionCreate = CollectionUpdate & { collection?: string };

export type CollectionHealth = {
  key: string;
  collection: string;
  model: string;
  provider: string;
  adapter: VectorDBType;
  service?: string;
  endpoint?: string;
  enabled: boolean;
  count: number;
  ok: boolean;
  status: 'ok' | 'down' | 'disabled';
  error?: string;
};

export type InspectCollectionOptions = {
  allowMissingLocalIndex?: boolean;
  ignoreGlobalDisabled?: boolean;
};

export function activeConfig(): { source: 'file' | 'defaults'; config: VectorServerConfig } {
  const fromDisk = loadVectorConfig(currentConfigPath());
  return { source: fromDisk ? 'file' : 'defaults', config: fromDisk ?? generateDefaultConfig() };
}

function currentConfigPath(): string {
  return process.env.ORACLE_DATA_DIR ? configPath(process.env.ORACLE_DATA_DIR) : configPath();
}

export function resolveCollection(
  config: VectorServerConfig,
  collection: string,
): [string, VectorCollectionConfig] | null {
  const direct = config.collections[collection];
  if (direct) return [collection, direct];
  return Object.entries(config.collections).find(([, value]) => value.collection === collection) ?? null;
}

export function atomicWriteVectorConfig(config: VectorServerConfig): string {
  const target = currentConfigPath();
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.${Date.now()}.tmp`);
  try {
    writeVectorConfig(config, tmp);
    fs.renameSync(tmp, target);
    return target;
  } catch (e) { try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {} throw e; }
}

export async function inspectCollection(
  key: string,
  col: VectorCollectionConfig,
  config: VectorServerConfig,
  options: InspectCollectionOptions = {},
): Promise<CollectionHealth> {
  const adapter = col.adapter || 'lancedb';
  if (col.enabled === false || (config.enabled !== true && !options.ignoreGlobalDisabled)) {
    return {
      key, collection: col.collection, model: col.model, provider: col.provider,
      adapter, service: col.service, endpoint: col.endpoint,
      enabled: false, count: 0, ok: false, status: 'disabled',
    };
  }
  const unavailable = localNativeVectorDisabledReason(adapter)
    || (!options.allowMissingLocalIndex && localVectorIndexMissingReason({
      type: adapter,
      dataPath: col.dataPath ?? config.dataPath,
      collectionName: col.collection,
    }));
  if (unavailable) {
    return {
      key, collection: col.collection, model: col.model, provider: col.provider,
      adapter, service: col.service, endpoint: col.endpoint,
      enabled: true, count: 0, ok: false, status: 'down', error: unavailable,
    };
  }
  const timeout = parseInt(process.env.ORACLE_VECTOR_HEALTH_TIMEOUT || '2000', 10);
  const preset = configToModels(config)[key];
  if (!preset) throw new Error(`Collection ${key} is not enabled`);
  let store: ReturnType<typeof createVectorStoreForModel> | undefined;
  try {
    store = runWithTenant(undefined, () => createVectorStoreForModel(preset)); // throws for an engine nobody provides (a moved one says which plugin to install): that is "down", not a crash
    await withYieldingTimeout(store.connect(), timeout);
    const stats = await withYieldingTimeout(store.getStats(), timeout);
    return {
      key, collection: col.collection, model: col.model, provider: col.provider,
      adapter, service: col.service, endpoint: col.endpoint,
      enabled: true, count: spaceVectorCount(stats.count), ok: true, status: 'ok', // a named space is told its own count, not the store's (#3388)
    };
  } catch (e) {
    return {
      key, collection: col.collection, model: col.model, provider: col.provider,
      adapter, service: col.service, endpoint: col.endpoint,
      enabled: true, count: 0, ok: false, status: 'down',
      error: e instanceof Error ? e.message : String(e),
    };
  } finally {
    await store?.close().catch(() => undefined);
  }
}

export function normalizedUpdate(body: CollectionUpdate): CollectionUpdate | { error: string } {
  const update: CollectionUpdate = {};
  const adapterProblem = body.adapter === undefined ? undefined : unknownVectorEngineProblem(body.adapter);
  if (adapterProblem) return { error: adapterProblem };
  if (body.adapter !== undefined) update.adapter = body.adapter;
  if (body.model !== undefined) {
    const model = body.model.trim();
    if (!model) return { error: 'model must be a non-empty string' };
    update.model = model;
  }
  if (body.provider !== undefined) {
    const provider = body.provider.trim();
    if (!provider) return { error: 'provider must be a non-empty string' };
    update.provider = provider;
  }
  if (body.service !== undefined) update.service = body.service;
  if (body.endpoint !== undefined) update.endpoint = body.endpoint;
  if (body.enabled !== undefined) update.enabled = body.enabled;
  if (body.primary !== undefined) update.primary = body.primary;
  if (body.embedder !== undefined) update.embedder = body.embedder;
  if (!Object.keys(update).length) return { error: 'body must include adapter, model, provider, service, endpoint, enabled, primary, or embedder' };
  return update;
}

export function normalizedCreate(key: string, body: CollectionCreate): VectorCollectionConfig | { error: string } {
  const adapterProblem = body.adapter === undefined ? undefined : unknownVectorEngineProblem(body.adapter);
  if (adapterProblem) return { error: adapterProblem };
  const collection = (body.collection ?? key).trim();
  const model = body.model?.trim();
  const provider = body.provider?.trim() ?? 'none';
  if (!collection) return { error: 'collection must be a non-empty string' };
  if (!model) return { error: 'model must be a non-empty string' };
  if (!provider) return { error: 'provider must be a non-empty string' };
  return {
    collection, model, provider, adapter: body.adapter ?? 'lancedb',
    ...(body.service !== undefined && { service: body.service }),
    ...(body.endpoint !== undefined && { endpoint: body.endpoint }),
    ...(body.enabled !== undefined && { enabled: body.enabled }),
    ...(body.primary !== undefined && { primary: body.primary }),
    ...(body.embedder !== undefined && { embedder: body.embedder }),
  };
}

/** Saved anyway (the server starts degraded with this same sentence), but said now: the provider named is one that left core (#3125). */
export function providerWarnings(provider: unknown): { warnings?: string[] } {
  const warning = movedEmbedderWarning(provider);
  return warning ? { warnings: [warning] } : {};
}

export function withPrimary(config: VectorServerConfig, primaryKey: string): VectorServerConfig {
  return {
    ...config,
    collections: Object.fromEntries(Object.entries(config.collections).map(([key, col]) => [
      key,
      key === primaryKey ? { ...col, primary: true } : { ...col, primary: false },
    ])),
  };
}

export function withoutCollection(config: VectorServerConfig, removeKey: string): VectorServerConfig {
  const entries = Object.entries(config.collections).filter(([key]) => key !== removeKey);
  if (!entries.some(([, col]) => col.primary) && entries[0]) entries[0][1] = { ...entries[0][1], primary: true };
  return { ...config, collections: Object.fromEntries(entries) };
}

export function vectorConfigState(config: VectorServerConfig, collections: CollectionHealth[]) {
  const enabled = config.enabled === true;
  const primaryKey = Object.entries(config.collections).find(([, col]) => col.primary)?.[0]
    ?? collections[0]?.key
    ?? 'bge-m3';
  const primary = collections.find((col) => col.key === primaryKey) ?? collections[0];
  return {
    enabled,
    ready: enabled && Boolean(primary?.ok),
    primary: primaryKey,
    reason: enabled ? primary?.error : 'vector section disabled',
    recommendedAction: enabled && !primary?.ok ? 'POST /api/vector/index/start' : null,
    collections: Object.fromEntries(collections.map((col) => [col.key, col])),
  };
}
