// The ⌘K palette's model list comes from the server (GET /api/v1/vector/config), not from a fixed list:
// a disabled collection (bge-m3 on m6) answers 400 to mode=vector, so it is never offered.
import { parseVectorConfig, toRows } from '../../pages/vector/lib/config';

export interface PaletteCollection { key: string; label: string }
export interface PaletteCollections { options: PaletteCollection[]; primary: string | null }

/** Enabled collections only, the primary first; `primary` is its key, or null when nothing is enabled. */
export function paletteCollections(raw: unknown): PaletteCollections {
  const rows = toRows(parseVectorConfig(raw)).filter((r) => r.enabled);
  rows.sort((a, b) => Number(b.primary) - Number(a.primary));
  return {
    options: rows.map((r) => ({ key: r.key, label: r.key })),
    primary: rows.find((r) => r.primary)?.key ?? rows[0]?.key ?? null,
  };
}

export async function fetchPaletteCollections(base = '/api/v1'): Promise<PaletteCollections> {
  const res = await fetch(`${base}/vector/config`);
  if (!res.ok) return { options: [], primary: null };
  return paletteCollections(await res.json());
}
