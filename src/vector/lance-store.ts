/**
 * Opens one LanceDB collection for reading, whoever it belongs to (#3436, #3458). Nothing uses it yet: private-store.ts
 * is its first caller, the shared store may follow.
 *
 * It fails closed and a read stores nothing: a missing folder or table is "no store", not an empty one, and a missing
 * model record is not filled in. Everything is looked at again on every call, so a held store whose folder was removed
 * is refused and one whose folder was replaced answers from the new folder.
 *
 * It asks nobody for a token, so it must not be a way into a private space's folder: lanceStoreFor refuses any place
 * inside the private root, links resolved. Only private-store.ts may call lanceStoreInPrivateRoot
 * (tests/build/private-store-one-door.test.ts).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Connection, Table } from '@lancedb/lancedb';
import { assertNotProductionDb, realProductionDataDir } from '@/db/production-db-guard.ts';
import { CLOSE_WAIT_MS, InFlight } from './lance-inflight.ts';
import { PRIVATE_VECTOR_ROOT, privateVectorRoot } from './private-vector-space.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';
import type { EmbeddingProvider } from './types.ts';

export interface LanceStoreSpec {
  dir: string;
  collection: string;
  embedder: Pick<EmbeddingProvider, 'embed' | 'dimensions'>;
  /** The embedder's model name; must be the one the rows were made with. */
  model: string;
  /** The folder and the one above it must be real folders of this user, closed to everyone else. */
  ownerOnly?: boolean;
}
export interface LanceHit { id: string; distance: number; metadata: Record<string, unknown> }
export interface LanceStore {
  count(): Promise<number>;
  /** Nearest rows first, without their text. */
  search(text: string, limit: number): Promise<LanceHit[]>;
}

type Handle = { db: Connection; table: Table };
type Opened = { identity: string; handle: Promise<Handle>; open?: Handle; work: InFlight };
const opened = new Map<string, Opened>();

/** No path in it, so a collection cannot name a folder elsewhere. */
const COLLECTION = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const NOT_SAFE = 'the vector folder is not safe to open';

/** `{"model": "...", "dimensions": 768}` next to the table, written with its first vectors: which model they came from. */
export const modelRecordPath = (dir: string, collection: string): string => path.join(dir, `${collection}.model.json`);

export const lanceStoreFor = (spec: LanceStoreSpec): Promise<LanceStore> => storeFor(spec, false);

/** For private-store.ts only, which checks the space's token first. */
export const lanceStoreInPrivateRoot = (spec: LanceStoreSpec): Promise<LanceStore> => storeFor(spec, true);

async function storeFor(spec: LanceStoreSpec, privateAllowed: boolean): Promise<LanceStore> {
  const using = <T>(work: (table: Table) => Promise<T>) => withTable(spec, privateAllowed, work);
  await safely('the vector store could not be opened', () => using(async () => undefined));
  return {
    count: () => safely('the vector store could not be read', () => using((table) => table.countRows())),
    search: (text, limit) => safely('the vector store could not be read', async () => {
      if (await using((table) => table.countRows()) === 0) return [];
      const [vector] = await spec.embedder.embed([text], 'query');
      return using(async (table) => { // looked at again: embedding can take seconds
        const rows = await table.vectorSearch(vector!).distanceType('cosine').select(['id', 'metadata', '_distance']).limit(limit).toArray();
        return rows.map((row) => ({ id: String(row.id), distance: Number(row._distance), metadata: JSON.parse(row.metadata || '{}') ?? {} }));
      });
    }),
  };
}

export async function closeLanceStores(): Promise<void> {
  const all = [...opened.values()];
  opened.clear();
  await Promise.all(all.map(closeQuietly));
}

/** Work on the table at its latest version, after every check. The handle is not closed while the work runs. */
async function withTable<T>(spec: LanceStoreSpec, privateAllowed: boolean, work: (table: Table) => Promise<T>): Promise<T> {
  const { dir, identity } = locate(spec, privateAllowed);
  checkModel(spec, dir);
  const key = `${dir}\0${spec.collection}`;
  let entry = opened.get(key);
  if (entry?.identity !== identity) {
    if (entry) void closeQuietly(entry);
    const made = { identity, work: new InFlight() } as Opened; // the opening is work too: no close comes before its end
    made.handle = made.work.run(() => safely('the vector store could not be opened', async () => (made.open = await open(dir, spec.collection))));
    opened.set(key, (entry = made));
  }
  const held = entry;
  try {
    return await held.work.run(async () => {
      const { table } = await held.handle;
      await table.checkoutLatest(); // another process may have written
      return work(table);
    });
  } catch (error) {
    if (opened.get(key) === held) { opened.delete(key); void closeQuietly(held); }
    throw error;
  }
}

async function open(dir: string, collection: string): Promise<Handle> {
  const lancedb = await import('@lancedb/lancedb');
  const db = await lancedb.connect(dir);
  try { return { db, table: await db.openTable(collection) }; } catch (error) { db.close(); throw error; }
}

/** The real folder, and which folder and table these are now. */
function locate(spec: LanceStoreSpec, privateAllowed: boolean): { dir: string; identity: string } {
  assertNotProductionDb(spec.dir, realProductionDataDir());
  if (!COLLECTION.test(spec.collection)) throw new VectorStoreUnavailable(NOT_SAFE);
  const table = path.join(spec.dir, `${spec.collection}.lance`);
  if (spec.ownerOnly) checkOwnerOnly(spec.dir, table);
  const dir = onDisk(() => fs.realpathSync.native(spec.dir)), realTable = onDisk(() => fs.realpathSync.native(table));
  assertNotProductionDb(dir, realProductionDataDir());
  if (!privateAllowed && (inPrivateRoot(dir) || inPrivateRoot(realTable))) throw new VectorStoreUnavailable(NOT_SAFE);
  const stats = [dir, realTable].map((folder) => onDisk(() => fs.statSync(folder)));
  if (!stats.every((stat) => stat.isDirectory())) throw new VectorStoreUnavailable(NOT_SAFE);
  return { dir, identity: stats.map((stat) => `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`).join('\0') }; // an inode number alone can be used again
}

/** A link could lead to a folder something else reads. */
function checkOwnerOnly(dir: string, table: string): void {
  for (const folder of [path.dirname(dir), dir, table]) {
    const stat = onDisk(() => fs.lstatSync(folder));
    const ours = process.getuid === undefined || stat.uid === process.getuid();
    const closed = folder === table || (stat.mode & 0o077) === 0; // the table lies inside a closed folder
    if (!stat.isDirectory() || !ours || !closed) throw new VectorStoreUnavailable(NOT_SAFE);
  }
}

/** By folder identity, as a path can be spelled in another case or go through a link; and by name, for the private root of another data dir. */
function inPrivateRoot(real: string): boolean {
  if (real.split(path.sep).some((name) => name.toLowerCase() === PRIVATE_VECTOR_ROOT)) return true;
  const root = fs.statSync(privateVectorRoot(process.env), { throwIfNoEntry: false });
  if (!root) return false;
  for (let folder = real; ; folder = path.dirname(folder)) {
    const stat = onDisk(() => fs.statSync(folder));
    if (stat.dev === root.dev && stat.ino === root.ino) return true;
    if (folder === path.dirname(folder)) return false;
  }
}

function onDisk<T>(look: () => T): T {
  try { return look(); } catch (error) {
    throw new VectorStoreUnavailable((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'there is no vector store yet' : NOT_SAFE);
  }
}

/** Always an error: ORACLE_VECTOR_IDENTITY_MISMATCH=warn does not reach here, and a missing record is not written. */
function checkModel(spec: LanceStoreSpec, dir: string): void {
  let record: { model?: unknown; dimensions?: unknown } | null = null;
  try { record = JSON.parse(fs.readFileSync(modelRecordPath(dir, spec.collection), 'utf8')); } catch { /* refused below */ }
  if (typeof record?.model !== 'string') throw new VectorStoreUnavailable('the vector store does not say which model it was made with');
  if (record.model !== spec.model || record.dimensions !== spec.embedder.dimensions) throw new VectorStoreUnavailable('the vector store was made with another model');
}

/** Our own errors are plain sentences. Of any other only its type is logged: a parser error can repeat stored text. */
async function safely<T>(reason: string, work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) {
    if (error instanceof VectorStoreUnavailable) throw error;
    console.warn(`[LanceStore] ${reason}: ${error instanceof Error ? error.name : 'unknown error'}`);
    throw new VectorStoreUnavailable(reason);
  }
}

async function closeQuietly(entry: Opened): Promise<void> {
  const closed = await entry.work.close(() => {
    try { entry.open?.table.close(); entry.open?.db.close(); } catch { /* it was closed already */ }
  }, CLOSE_WAIT_MS);
  if (!closed) console.warn(`[LanceStore] still working after ${CLOSE_WAIT_MS} ms: left open, closed when it is done`);
}
