/**
 * GET /api/vector/documents — browse indexed vector documents.
 */

import { t } from 'elysia';
import { sqlite } from '@/db/index.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { defaultTenantHits, readsDefaultByOmission, tenantOfMetadata } from '@/search/default-tenant-hits.ts';
import { hostsOtherTenants } from '@/routes/health/tenant-stats.ts';
import { getEmbeddingModels, getVectorStoreByModel } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import type { VectorQueryResult, VectorStoreAdapter } from '@/vector/types.ts';
import { route } from '../route.ts';
import { tenantFilterHits } from './tenant-filter-hits.ts';
import { isSharedVectorRefusal } from '@/vector/shared-vector-guard.ts';

interface DocumentItem {
  id: string;
  document: string;
  metadata: Record<string, unknown>;
}

interface VectorDocumentsDeps {
  getStore?: (collection?: string) => VectorStoreAdapter;
  getModels?: () => Record<string, unknown>;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

function parsePositiveInt(value: string | undefined, fallback: number, max?: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  const normalized = Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  return max ? Math.min(normalized, max) : normalized;
}

function parseOffset(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function resolveCollection(collection: string | undefined, getModels?: () => Record<string, unknown>): string | null {
  const models = getModels?.();
  const fallback = primaryModelKey(models);
  const name = (collection || fallback).trim() || fallback;
  if (!models) return name;
  if (name in models) return name;
  const byCollectionName = Object.values(models).find(
    (m) => typeof m === 'object' && m && 'collection' in m && (m as { collection: string }).collection === name,
  );
  return byCollectionName ? name : null;
}

function normalizeMetadata(metadata: unknown): Record<string, unknown> {
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    return metadata as Record<string, unknown>;
  }
  return {};
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  return String(value);
}

function pageItems(
  ids: string[],
  documents: unknown[],
  metadatas: unknown[],
  offset = 0,
  limit = ids.length,
): DocumentItem[] {
  return ids.slice(offset, offset + limit).map((id, index) => {
    const sourceIndex = offset + index;
    return {
      id,
      document: text(documents[sourceIndex]),
      metadata: normalizeMetadata(metadatas[sourceIndex]),
    };
  });
}

/** The page is cut after a tenant filter: a named tenant, or no tenant header while other tenants share this arra (#3313). */
function scopedRead(): boolean {
  return Boolean(currentTenantId()) || (readsDefaultByOmission() && hostsOtherTenants());
}

function filterTenantItems(items: DocumentItem[]): DocumentItem[] {
  const tenantId = currentTenantId();
  // The stamp says which run made a vector, not whose note it is: that is asked too.
  if (tenantId) return tenantFilterHits(items.filter((item) => tenantOfMetadata(item.metadata) === tenantId), (item) => item.id, (item) => item.metadata, 'own');
  // No tenant header = the default tenant (#3313): another tenant's vectors never list here.
  if (scopedRead()) return defaultTenantHits(sqlite, items, (item) => item.id, (item) => item.metadata);
  return items;
}

async function listWithQuery(
  store: VectorStoreAdapter,
  offset: number,
  limit: number,
): Promise<{ items: DocumentItem[]; totalFallback: number }> {
  const result: VectorQueryResult = await store.query('', scopedRead() ? MAX_LIMIT : offset + limit);
  const scoped = filterTenantItems(pageItems(result.ids, result.documents, result.metadatas));
  return {
    items: scoped.slice(offset, offset + limit),
    totalFallback: scoped.length,
  };
}

export default route('GET /api/vector/documents', (app, path, deps: VectorDocumentsDeps = {}) => {
  const getStore = deps.getStore ?? getVectorStoreByModel;
  const getModels = deps.getModels ?? (deps.getStore ? undefined : getEmbeddingModels);

  return app.get(path,
    async ({ query, set }) => {
      const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
      const pageFallback = parsePositiveInt(query.page, DEFAULT_PAGE);
      const offset = parseOffset(query.offset, (pageFallback - 1) * limit);
      const page = query.page ? pageFallback : Math.floor(offset / limit) + 1;
      const collection = resolveCollection(query.collection, getModels);
      if (!collection) {
        set.status = 404;
        return { error: `Unknown vector collection: ${query.collection}`, items: [], total: 0, page, limit, offset };
      }

      try {
        const store = getStore(collection);
        await store.connect();
        await store.ensureCollection();

        const stats = await store.getStats().catch(() => ({ count: 0 }));
        let listed: { items: DocumentItem[]; totalFallback: number };

        if (store.getAllEmbeddings) {
          try {
            const all = await store.getAllEmbeddings(scopedRead() ? MAX_LIMIT : offset + limit);
            const docs = (all as { documents?: unknown[] }).documents;
            listed = Array.isArray(docs)
              ? (() => {
                  const scoped = filterTenantItems(pageItems(all.ids, docs, all.metadatas));
                  return { items: scoped.slice(offset, offset + limit), totalFallback: scoped.length };
                })()
              : await listWithQuery(store, offset, limit);
          } catch {
            listed = await listWithQuery(store, offset, limit);
          }
        } else {
          listed = await listWithQuery(store, offset, limit);
        }

        const total = scopedRead() ? listed.totalFallback : stats.count || listed.totalFallback;
        return { items: listed.items, total, page, limit, offset };
      } catch (error) {
        set.status = isSharedVectorRefusal(error) ? 400 : 500;
        const message = error instanceof Error ? error.message : String(error);
        return { error: 'Vector documents browse failed', message, items: [], total: 0, page, limit, offset };
      }
    },
    {
      query: t.Object({
        collection: t.Optional(t.String()),
        page: t.Optional(t.String()),
        limit: t.Optional(t.String()),
        offset: t.Optional(t.String()),
      }),
      detail: {
        tags: ['vector'],
        menu: { group: 'tools', order: 56 },
        summary: 'Browse documents in a vector collection',
      },
    },
  );
});
