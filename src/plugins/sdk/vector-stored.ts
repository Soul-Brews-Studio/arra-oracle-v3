/**
 * What a vector store holds under some ids, read for the `host.vector` ownership check (#3388), and what one stored
 * metadata says about its owner (`stampOf`):
 *   - a space: `tenant_id` (or `tenantId` / `tenant`) is a non-blank string, lowercased;
 *   - 'none': the metadata is an object with no tenant key: unstamped, the default space's;
 *   - 'unknown': the metadata is not an object (null, a string, an array) or the stamp is not a non-blank string. That is
 *     "cannot say", never "unstamped": a row an older build or another writer left this way is nobody's to take.
 */
import { MAX_PROXY_LIMIT } from '@/vector/adapters/proxy.ts';

type Read = { ids: string[]; metadatas: unknown[] };
export type OwnershipReader = {
  getMetadataByIds?(ids: string[]): Promise<Read>;
  getAllMetadata?(limit?: number): Promise<Read>;
  getAllEmbeddings?(limit?: number): Promise<Read>;
  getStats?(): Promise<{ count: number }>;
  getStatsStrict?(): Promise<{ count: number }>;
};
export type Stored = Map<string, unknown>;
export type Stamp = { space: string } | 'none' | 'unknown';
/** The most rows a whole read is asked for: what the proxy export gives at most. A larger store is never proven whole. */
export const WHOLE_STORE_CAP = MAX_PROXY_LIMIT;

export function stampOf(metadata: unknown): Stamp {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return 'unknown';
  const m = metadata as Record<string, unknown>;
  const value = m.tenant_id ?? m.tenantId ?? m.tenant;
  if (value === undefined || value === null) return 'none';
  return typeof value === 'string' && value.trim() ? { space: value.trim().toLowerCase() } : 'unknown';
}

/** The stored metadata of `ids`, out of a read answer. An answer that is not two arrays in step holds nothing usable: throws. */
export function toStored(read: Read, ids: string[]): Stored {
  if (!Array.isArray(read?.ids) || !Array.isArray(read.metadatas) || read.ids.length !== read.metadatas.length) throw new Error('host.vector: the vector store gave an unreadable answer for these ids; nothing was done (#3388)');
  const wanted = new Set(ids);
  const out: Stored = new Map();
  for (let i = 0; i < read.ids.length; i++) if (wanted.has(read.ids[i])) out.set(read.ids[i], read.metadatas[i]);
  return out;
}

/**
 * Every row of a store with no by-id read, or null when it cannot prove the answer is complete (a miss would read as "free").
 * The proof: the store's own count, a real non-negative integer (a missing or malformed one proves nothing); one row more than
 * that is asked for; exactly `count` rows come back, each id once, each with its metadata.
 * "No proof" (null) is also the answer when the count or the whole read FAILS: no export route, an error status, a timeout.
 * It never rejects the write by itself; the caller then applies its no-proof rule. ONE read per call, however many ids, and
 * metadata only where the store has such a read (the proxy store asks its service for `fields=metadata`): no embeddings.
 */
export async function wholeStore(store: OwnershipReader, ids: string[]): Promise<Stored | null> {
  const readAll = store.getAllMetadata ?? store.getAllEmbeddings;
  const stats = store.getStatsStrict ?? store.getStats;
  if (!readAll || !stats) return null;
  try {
    const count: unknown = (await stats.call(store))?.count;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count + 1 > WHOLE_STORE_CAP) return null;
    const read = await readAll.call(store, count + 1);
    if (!Array.isArray(read?.ids) || !Array.isArray(read.metadatas) || read.ids.length !== count || read.metadatas.length !== count) return null;
    const seen = new Set<string>();
    for (let i = 0; i < count; i++) {
      if (typeof read.ids[i] !== 'string' || seen.has(read.ids[i])) return null;
      seen.add(read.ids[i]);
    }
    return toStored(read, ids);
  } catch { return null; }
}
