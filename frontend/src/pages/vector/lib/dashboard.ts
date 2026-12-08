// View-model for the Vector overview: collection cards and health summaries.
import type {
  LoadState, VectorFreshness, VectorHealthResponse, VectorIndexModelEntry, VectorIndexModelsResponse,
  VectorProviderHealth, VectorServiceHealthRow, VectorStorageHealth,
} from './types';

export interface VectorCollectionCard {
  key: string;
  collection: string;
  adapter: string;
  model: string;
  /** The embedding service the collection chose (health engine row); undefined = built-in backend. */
  service?: string;
  count?: number;
  healthy: boolean;
  healthLabel: string;
  healthDetail?: string;
}

function healthFor(key: string, model: VectorIndexModelEntry, health?: VectorHealthResponse | null) {
  return health?.engines?.find((e) => e.key === key || e.collection === model.collection || e.model === model.model);
}

function healthLabel(healthy: boolean, error?: string): string {
  if (healthy) return 'Healthy';
  return error ? 'Down' : 'Unavailable';
}

export function buildVectorCollectionCards(
  models?: VectorIndexModelsResponse | null,
  health?: VectorHealthResponse | null,
): VectorCollectionCard[] {
  return Object.entries(models?.models ?? {})
    .map(([key, model]) => {
      const engine = healthFor(key, model, health);
      const healthy = engine ? engine.ok !== false : health?.status === 'ok';
      const detail = engine?.error ?? health?.error;
      return {
        key,
        collection: model.collection,
        adapter: model.adapter || 'lancedb',
        model: model.model,
        service: engine?.embedderService,
        count: model.count,
        healthy,
        healthLabel: healthLabel(healthy, detail),
        healthDetail: detail,
      };
    })
    .sort((a, b) => a.collection.localeCompare(b.collection));
}

export function vectorDashboardSummary(cards: VectorCollectionCard[], state: LoadState): string {
  if (state === 'loading') return 'Loading vector collections…';
  if (state === 'error' && cards.length === 0) return 'Vector status is unavailable.';
  if (cards.length === 0) return 'No vector collections are registered.';
  const healthy = cards.filter((c) => c.healthy).length;
  return `${healthy}/${cards.length} vector collections healthy.`;
}

export function docCountLabel(count?: number): string {
  if (typeof count !== 'number') return 'unknown docs';
  return `${count.toLocaleString()} doc${count === 1 ? '' : 's'}`;
}

export function vectorTotals(cards: VectorCollectionCard[]) {
  const knownDocs = cards.reduce((sum, c) => sum + (typeof c.count === 'number' ? c.count : 0), 0);
  const hasUnknownDocs = cards.some((c) => typeof c.count !== 'number');
  return { collections: cards.length, knownDocs, hasUnknownDocs };
}

export function docsLabel(cards: VectorCollectionCard[]): string {
  const { collections, knownDocs, hasUnknownDocs } = vectorTotals(cards);
  if (!collections) return 'No collection data yet';
  if (hasUnknownDocs) return `${knownDocs.toLocaleString()}+ docs across ${collections} collections`;
  return `${knownDocs.toLocaleString()} docs · ${collections} collections`;
}

export function providerSummary(providers: VectorProviderHealth[] = []): string {
  if (!providers.length) return 'Provider detection unavailable';
  return `${providers.filter((p) => p.available).length}/${providers.length} providers available`;
}

export function serviceSummary(services: VectorServiceHealthRow[] = []): string {
  if (!services.length) return 'Service registry unavailable';
  return `${services.filter((s) => s.available).length}/${services.length} services up`;
}

export function storageSummary(storage: VectorStorageHealth[] = []): string {
  if (!storage.length) return 'Storage status unavailable';
  return `${storage.filter((s) => s.status === 'green').length}/${storage.length} storage backends healthy`;
}

export function freshnessLine(freshness?: VectorFreshness): string {
  if (!freshness) return 'Unknown';
  return `${freshness.status} · ${freshness.totalIndexed.toLocaleString()} indexed`;
}

export function pendingLine(freshness?: VectorFreshness): string {
  if (!freshness || typeof freshness.docsPending !== 'number') return 'Pending count unavailable';
  const source = typeof freshness.sourceDocs === 'number' ? ` of ${freshness.sourceDocs.toLocaleString()} source docs` : '';
  return `${freshness.docsPending.toLocaleString()} pending${source}`;
}

export function serviceDetail(service: VectorServiceHealthRow): string {
  const status = service.health?.status ?? (service.available ? 'up' : 'unknown');
  const error = service.health?.error ? ` · ${service.health.error}` : '';
  return `${service.name}: ${status}${error}`;
}

/** A time the API sends as epoch milliseconds ("1787249089868") or ISO text, shown as local date and minute. */
export function whenText(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return 'unknown';
  const date = new Date(/^\d+$/.test(String(value)) ? Number(value) : value);
  if (Number.isNaN(date.getTime())) return String(value);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}
