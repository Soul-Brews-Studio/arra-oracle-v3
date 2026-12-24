// The ⌘K palette's model list comes from the server (GET /api/v1/vector/config), not from a fixed list:
// a disabled collection (bge-m3 on m6) answers 400 to mode=vector, so it is never offered.
// The search pages' model picker reads the same list (#3179), with the rows of each collection beside it.
import { parseVectorConfig, toRows, type VectorConfig, type VectorConfigRow } from '../../pages/vector/lib/config';

export interface PaletteCollection {
  key: string;
  label: string;
  /** Rows in the collection, from the same response (`doc_counts`). Absent when the server gave no usable number. */
  count?: number;
}
export interface PaletteCollections { options: PaletteCollection[]; primary: string | null }

/**
 * `doc_counts` says 0 for a collection whose store would not open (src/routes/vector/config-api-utils.ts), which is
 * "not counted", not "empty": its health says so, and then there is no count to show.
 */
function rowCount(row: VectorConfigRow): number | undefined {
  if (row.health && !row.health.ok) return undefined;
  return typeof row.count === 'number' && Number.isFinite(row.count) && row.count >= 0 ? row.count : undefined;
}

/**
 * The collection a search with no `model` uses, by the server's own rule (primaryModelKey, src/vector/primary-model.ts):
 * the one marked primary when it is enabled, else `bge-m3` when that is enabled, else the first enabled one in config
 * order. The picker leaves `?model=` out for this one, so it has to be the collection that really answers.
 */
function primaryKey(config: VectorConfig): string | null {
  const entries = Object.entries(config.collections);
  const enabled = entries.filter(([, col]) => col.enabled).map(([key]) => key);
  const marked = entries.find(([, col]) => col.primary)?.[0];
  if (marked && enabled.includes(marked)) return marked;
  if (enabled.includes('bge-m3')) return 'bge-m3';
  return enabled[0] ?? null;
}

/** Enabled collections only, the primary first; `primary` is its key, or null when nothing is enabled. */
export function paletteCollections(raw: unknown): PaletteCollections {
  const config = parseVectorConfig(raw);
  const primary = primaryKey(config);
  const rows = toRows(config).filter((r) => r.enabled);
  rows.sort((a, b) => Number(b.key === primary) - Number(a.key === primary));
  return {
    options: rows.map((r) => {
      const count = rowCount(r);
      return count === undefined ? { key: r.key, label: r.key } : { key: r.key, label: r.key, count };
    }),
    primary,
  };
}

/** The one read of the list. A server that cannot answer gives null: "could not ask" is not "nothing is enabled". */
export async function loadPaletteCollections(base = '/api/v1'): Promise<PaletteCollections | null> {
  const res = await fetch(`${base}/vector/config`);
  return res.ok ? paletteCollections(await res.json()) : null;
}

export async function fetchPaletteCollections(base = '/api/v1'): Promise<PaletteCollections> {
  return (await loadPaletteCollections(base)) ?? { options: [], primary: null };
}
