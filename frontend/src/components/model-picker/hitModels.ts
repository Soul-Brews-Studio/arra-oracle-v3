// Which collection's vectors found a search hit (#3179). The server names it per hit: `model` on a vector or hybrid
// hit, and under `model=multi` also `models`, every collection that found it, best rank first (src/server/types.ts).
import type { Document } from '../../api/oracle';

/** The collection keys to show on a hit; none for a hit only full-text search found. */
export function hitModels(doc: Pick<Document, 'source' | 'model' | 'models'>): string[] {
  if (doc.source === 'fts') return [];
  const named = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
  const many = Array.isArray(doc.models) ? doc.models.filter(named) : [];
  if (many.length > 0) return many;
  return named(doc.model) ? [doc.model] : [];
}
