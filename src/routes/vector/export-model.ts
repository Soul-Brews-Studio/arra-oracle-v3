/**
 * What the /api/vector/export routes share: collection resolution, the progress stream, store cleanup.
 */

import { COLLECTION_NAME } from '@/const.ts';
import { createVectorStoreForModel, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import type { VectorCollectionConfig, VectorServerConfig } from '@/vector/config.ts';
import type { VectorStoreAdapter } from '@/vector/types.ts';
<<<<<<< Updated upstream
import { runWithTenant } from '@/middleware/tenant.ts';
import { spaceVectorCount } from '@/vector/space-count.ts';
=======
import { currentTenantId } from '@/middleware/tenant.ts';
import type { StoreKind } from './tenant-filter-hits.ts';
>>>>>>> Stashed changes
import { activeConfig, resolveCollection as resolveConfigCollection } from './config-api-utils.ts';
import { tenantFilterHits, type StoreKind } from './tenant-filter-hits.ts';

export interface VectorExportDeps {
  getStore?: (collection?: string) => VectorStoreAdapter;
  getModels?: () => Record<string, unknown>;
  getConfig?: () => VectorServerConfig;
}

const DEFAULT_COLLECTION = 'bge-m3';
export const DEFAULT_EXPORT_LIMIT = 50_000;
const encoder = new TextEncoder();

export type GetStore = NonNullable<VectorExportDeps['getStore']>;
type CollectionSelection = { storeKey: string; filename: string };

function progressEvent(event: string, payload: Record<string, unknown>): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

export function progressStream(getStore: GetStore, collection: string): ReadableStream<Uint8Array> {
  return new ReadableStream({
    async start(controller) {
      let store: VectorStoreAdapter | undefined;
      try {
        store = getStore(collection);
        await store.connect();
        await store.ensureCollection();
        if (!store.getAllEmbeddings) {
          controller.enqueue(progressEvent('error', { error: 'Vector export is not supported' }));
          return;
        }
        const stats = await store.getStats().catch(() => ({ count: 0 }));
        const limit = stats.count > 0 ? stats.count : DEFAULT_EXPORT_LIMIT;
        // The store holds every space's vectors: a named space is told its own numbers only, as the export itself is (#3388).
        controller.enqueue(progressEvent('progress', { status: 'starting', processed: 0, total: spaceVectorCount(stats.count) }));
        const total = tenantDump(await store.getAllEmbeddings(limit), 'shared').ids.length;
        const step = Math.max(1, Math.ceil(total / 20));
        for (let processed = 0; processed < total;) {
          processed = Math.min(total, processed + step);
          controller.enqueue(progressEvent('progress', { status: 'exporting', processed, total }));
        }
        controller.enqueue(progressEvent('complete', { status: 'completed', processed: total, total }));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        controller.enqueue(progressEvent('error', { error: 'Vector export progress failed', message }));
      } finally {
        await closeStore(store);
        controller.close();
      }
    },
  });
}

type Dump = { ids: string[]; embeddings: number[][]; metadatas: any[]; documents?: string[] };

/** Keep the rows this reader may see, ids/documents/embeddings/metadatas in step (#3383). */
export function tenantDump(dump: Dump, kind: StoreKind): Dump {
  const rows = dump.ids.map((id, i) => i);
  const kept = tenantFilterHits(rows, (i) => dump.ids[i], (i) => dump.metadatas?.[i], kind);
  if (kept.length === rows.length) return dump;
  return {
    ...dump,
    ids: kept.map((i) => dump.ids[i]),
    embeddings: kept.map((i) => dump.embeddings[i]),
    metadatas: kept.map((i) => dump.metadatas?.[i]),
    ...(dump.documents ? { documents: kept.map((i) => dump.documents![i]) } : {}),
  };
}

export async function closeStore(store?: Pick<VectorStoreAdapter, 'close'>): Promise<void> {
  await store?.close?.().catch(() => {});
}

/**
 * The store one export reads: its own, because the export closes it when it is done. `getVectorStoreByModel` is the shared cached
 * store, and closing that left every later caller (`host.vector.connect`, so the export plugin's import) with "not connected"
 * until a restart (#3146). Same collection, same model rule as the cache (the primary collection).
 */
export const ownStore: GetStore = (model) => {
  const models = getEmbeddingModels();
  const preset = (model && models[model]) || models[primaryModelKey(models)];
  if (!preset) throw new Error('No embedding models configured');
  return runWithTenant(undefined, () => createVectorStoreForModel(preset)); // the shared store, where every run writes (#3388)
};

/**
 * Whose store an export reads. 'own' only for a named tenant on a lancedb / sqlite-vec preset, the adapters whose path goes
 * through tenantDataPath (factory.ts); proxy and plugin engines hand every tenant the one shared store (#3383).
 */
export function exportStoreKind(storeKey: string, deps: VectorExportDeps): StoreKind {
  if (!currentTenantId()) return 'shared';
  const models = (deps.getModels?.() ?? getEmbeddingModels()) as Record<string, { adapter?: string } | undefined>;
  const preset = models[storeKey] ?? models[primaryModelKey(models as never)];
  const adapter = preset ? (preset.adapter || 'lancedb') : '';
  return adapter === 'lancedb' || adapter === 'sqlite-vec' ? 'own' : 'shared';
}

function modelCollectionName(model: unknown): string | null {
  return typeof model === 'object'
    && model !== null
    && 'collection' in model
    && typeof model.collection === 'string'
    ? model.collection
    : null;
}

function isPrimaryCollection(collection: VectorCollectionConfig): boolean {
  return collection.primary === true;
}

function isLegacyCollectionAliasTarget(collection: string | null | undefined): boolean {
  return typeof collection === 'string' && collection.startsWith(`${COLLECTION_NAME}_`);
}

function preferredConfigCollection(config: VectorServerConfig): [string, VectorCollectionConfig] | null {
  const entries = Object.entries(config.collections);
  return entries.find(([, collection]) => isPrimaryCollection(collection)) ?? entries[0] ?? null;
}

function preferredModelKey(models: Record<string, unknown>): string | null {
  return DEFAULT_COLLECTION in models ? DEFAULT_COLLECTION : Object.keys(models)[0] ?? null;
}

function configForResolution(getConfig?: () => VectorServerConfig, getModels?: () => Record<string, unknown>) {
  if (getConfig) return getConfig();
  return getModels ? null : activeConfig().config;
}

export function resolveExportCollection(collection: string | undefined, deps: VectorExportDeps): CollectionSelection | null {
  const resolved = (collection || DEFAULT_COLLECTION).trim() || DEFAULT_COLLECTION;
  const config = configForResolution(deps.getConfig, deps.getModels);
  if (config) {
    const match = resolveConfigCollection(config, resolved);
    if (resolved === COLLECTION_NAME) {
      const preferred = preferredConfigCollection(config);
      if (preferred && isLegacyCollectionAliasTarget(preferred[1].collection) && preferred[0] !== match?.[0]) {
        return { storeKey: preferred[0], filename: resolved };
      }
    }
    return match ? { storeKey: match[0], filename: resolved } : null;
  }

  const models = deps.getModels?.();
  if (!models) return { storeKey: resolved, filename: resolved };
  if (resolved in models) return { storeKey: resolved, filename: resolved };
  const byCollection = Object.entries(models).find(([, model]) => modelCollectionName(model) === resolved);
  if (byCollection) return { storeKey: byCollection[0], filename: resolved };
  const preferred = resolved === COLLECTION_NAME ? preferredModelKey(models) : null;
  const preferredCollection = preferred ? modelCollectionName(models[preferred]) : null;
  return preferred && isLegacyCollectionAliasTarget(preferredCollection) ? { storeKey: preferred, filename: resolved } : null;
}

export function errorStatus(error: unknown): number {
  const status = (error as { status?: unknown; statusCode?: unknown })?.status
    ?? (error as { statusCode?: unknown })?.statusCode;
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status < 600 ? status : 500;
}
