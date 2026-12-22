/**
 * Opens a private space's own vector store (#3436): one LanceDB folder per space, apart from the shared store.
 *
 * Nothing calls this yet; search and learn get it in the next step. It gives out two reads only, not the adapter, so a
 * caller cannot reach a method that skips the checks. Every call asks again for the token mark: a store handed on to
 * other work does not answer there.
 *
 * It fails closed. Whatever is wrong, the caller gets PrivateVectorsUnavailable, and never the shared store. Opening
 * for a read creates nothing: a missing folder is "no store", not an empty one.
 */
import fs from 'node:fs';
import { assertNotProductionDb, realProductionDataDir } from '@/db/production-db-guard.ts';
import { privateTokenAccepted } from '@/middleware/private-token-mark.ts';
import { LanceDBAdapter } from './adapters/lancedb.ts';
import { withEmbedderIdentityGuard } from './embedder-identity.ts';
import { PrivateEmbedder } from './private-embedder.ts';
import { privateVectorSpace, type PrivateVectorSpace } from './private-vector-space.ts';

export const PRIVATE_COLLECTION = 'private_docs';
export interface PrivateHit { id: string; distance: number; metadata: Record<string, unknown> }
export interface PrivateStore {
  count(): Promise<number>;
  /** Nearest rows stamped with this space. The caller still checks each id against the space's own documents. */
  search(text: string, limit: number): Promise<PrivateHit[]>;
}

/** `message` is safe to show: no space id, path, URL or text. The detail goes to the server log. */
export class PrivateVectorsUnavailable extends Error {
  readonly code = 'private_vectors_unavailable';
  constructor(reason: string) { super(reason); this.name = 'PrivateVectorsUnavailable'; }
}

type Opened = { key: string; adapter: Promise<LanceDBAdapter> };
const opened = new Map<string, Opened>();

export async function privateStoreFor(spaceId: string): Promise<PrivateStore> {
  assertMark(spaceId); // first: no path is built and no disk is read without the space's token
  const rule = privateVectorSpace(spaceId);
  if (!rule.on) throw new PrivateVectorsUnavailable(rule.reason);
  const { space } = rule;
  const adapter = await adapterFor(space);
  const read = <T>(work: () => Promise<T>): Promise<T> => { assertMark(space.id); return safely('the private vector store could not be read', work); };
  return {
    count: async () => read(async () => (await adapter.getStatsStrict()).count),
    search: async (text, limit) => read(async () => {
      if ((await adapter.getStatsStrict()).count === 0) return []; // query() would create the missing table
      const found = await adapter.query(text, limit);
      return found.ids.flatMap((id, i) => {
        const metadata = found.metadatas[i] ?? {};
        return metadata.tenant_id === space.id ? [{ id, distance: found.distances[i]!, metadata }] : [];
      });
    }),
  };
}

export async function closePrivateStores(): Promise<void> {
  const all = [...opened.values()];
  opened.clear();
  await Promise.all(all.map(closeQuietly));
}

function assertMark(spaceId: string): void {
  if (!privateTokenAccepted(spaceId)) throw new PrivateVectorsUnavailable('the space was not opened with its token');
}

async function adapterFor(space: PrivateVectorSpace): Promise<LanceDBAdapter> {
  // The folder is looked at on every call: one that was removed or replaced must not be answered from an old handle.
  const key = [folderIdentity(space), space.embedUrl, space.embedModel].join('\0');
  const cached = opened.get(space.id);
  if (cached?.key === key) return cached.adapter;
  const entry: Opened = { key, adapter: safely('the private vector store could not be opened', () => open(space)) };
  opened.set(space.id, entry);
  if (cached) void closeQuietly(cached);
  try { return await entry.adapter; } catch (error) {
    if (opened.get(space.id) === entry) opened.delete(space.id);
    throw error;
  }
}

async function open(space: PrivateVectorSpace): Promise<LanceDBAdapter> {
  const embedder = new PrivateEmbedder(space.embedUrl, space.embedModel);
  const adapter = new LanceDBAdapter(PRIVATE_COLLECTION, space.dir, embedder);
  // Pins model and size inside the folder. Always an error: ORACLE_VECTOR_IDENTITY_MISMATCH=warn is for the shared store.
  withEmbedderIdentityGuard(adapter, {
    adapterName: 'lancedb', collectionName: PRIVATE_COLLECTION, embedder, modelName: space.embedModel,
    registryPath: `${space.dir}/.embedder-identity.json`, policy: 'error',
  });
  try { await adapter.connect(); } catch (error) { await adapter.close(); throw error; }
  return adapter;
}

/** Both folders must be real, ours, and closed to other users; a symlink could lead to a folder something else reads. */
function folderIdentity(space: PrivateVectorSpace): string {
  assertNotProductionDb(space.dir, realProductionDataDir());
  let identity = '';
  for (const dir of [space.root, space.dir]) {
    const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!stat) throw new PrivateVectorsUnavailable('the space has no vector store yet');
    const ours = process.getuid === undefined || stat.uid === process.getuid();
    if (!stat.isDirectory() || !ours || (stat.mode & 0o077) !== 0) throw new PrivateVectorsUnavailable('the private vector folder is not safe to open');
    identity = `${stat.dev}:${stat.ino}`;
  }
  return `${space.dir}\0${identity}`;
}

async function safely<T>(reason: string, work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) {
    console.warn(`[PrivateVectors] ${reason}: ${error instanceof Error ? error.message : String(error)}`);
    throw new PrivateVectorsUnavailable(reason);
  }
}

async function closeQuietly(entry: Opened): Promise<void> {
  try { await (await entry.adapter).close(); } catch { /* it never opened */ }
}
