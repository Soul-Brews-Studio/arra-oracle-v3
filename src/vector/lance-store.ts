/**
 * Opens one LanceDB collection for reading, whoever it belongs to (#3436, #3458). private-store.ts is its first caller, the
 * shared store may follow; lance-change.ts does the writing.
 *
 * It fails closed and a read stores nothing: a missing folder or table is "no store", not an empty one, and a missing
 * model record is not filled in. Everything is looked at again on every call, so a held store whose folder was removed
 * is refused and one whose folder was replaced answers from the new folder.
 *
 * It asks nobody for a token, so it must not be a way into a private space's folder: lanceStoreFor refuses any place
 * inside the private root, links resolved, any folder other users can write, and any call made in a private space. Only
 * private-store.ts may call lanceStoreInPrivateRoot, and only lance-change.ts openPrivateTable (tests/build/private-store-one-door.test.ts).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Connection, Table } from '@lancedb/lancedb';
import { assertNotProductionDb, realProductionDataDir } from '@/db/production-db-guard.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { errorForLog } from '@/util/log-text.ts';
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
  /** Every row's id and metadata: no vector. */
  rows(): Promise<Array<{ id: string; metadata: Record<string, unknown> }>>;
  /** Nearest rows first, without their text. */
  search(text: string, limit: number): Promise<LanceHit[]>;
}

type Handle = { db: Connection; table: Table };
type Opened = { identity: string; handle: Promise<Handle> };
const opened = new Map<string, Opened>();
let shutDown = false;

/** No path in it, so a collection cannot name a folder elsewhere. */
const COLLECTION = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const NOT_SAFE = 'the vector folder is not safe to open';

/** `{"model": "...", "dimensions": 768}` next to the table, written with its first vectors: which model they came from. */
export const modelRecordPath = (dir: string, collection: string): string => path.join(dir, `${collection}.model.json`);

export const lanceStoreFor = (spec: LanceStoreSpec): Promise<LanceStore> => storeFor(spec, false);

/** For private-store.ts only, which checks the space's token first. */
export const lanceStoreInPrivateRoot = (spec: LanceStoreSpec): Promise<LanceStore> => storeFor(spec, true);

/** The table to change, for lance-change.ts only: its caller holds the folder's lock. */
export const openPrivateTable = (spec: LanceStoreSpec): Promise<Table> => tableOf(spec, true);

async function storeFor(spec: LanceStoreSpec, privateAllowed: boolean): Promise<LanceStore> {
  const ready = () => tableOf(spec, privateAllowed);
  await safely('the vector store could not be opened', ready);
  return {
    count: () => safely('the vector store could not be read', async () => (await ready()).countRows()),
    rows: () => safely('the vector store could not be read', async () => (await (await ready()).query().select(['id', 'metadata']).toArray())
      .map((row) => ({ id: String(row.id), metadata: JSON.parse(row.metadata || '{}') ?? {} }))),
    search: (text, limit) => safely('the vector store could not be read', async () => {
      if (await (await ready()).countRows() === 0) return [];
      const [vector] = await spec.embedder.embed([text], 'query');
      const table = await ready(); // again: embedding can take seconds
      const rows = await table.vectorSearch(vector!).distanceType('cosine').select(['id', 'metadata', '_distance']).limit(limit).toArray();
      return rows.map((row) => ({ id: String(row.id), distance: Number(row._distance), metadata: JSON.parse(row.metadata || '{}') ?? {} }));
    }),
  };
}

export async function closeLanceStores(): Promise<void> {
  const all = [...opened.values()];
  opened.clear();
  await Promise.all(all.map(closeQuietly));
}

/** For the end of the process: closes every store, and none opens again. */
export async function shutDownLanceStores(): Promise<void> {
  shutDown = true;
  await closeLanceStores();
}

export function assertStoresMayOpen(): void {
  if (shutDown) throw new VectorStoreUnavailable('the server is shutting down');
}

/** The table at its latest version, after every check. */
async function tableOf(spec: LanceStoreSpec, privateAllowed: boolean): Promise<Table> {
  assertStoresMayOpen();
  if (!privateAllowed && isPrivateSpace(currentTenantId())) throw new VectorStoreUnavailable('a private space does not use a shared vector store');
  const { dir, identity } = locate(spec, privateAllowed);
  checkModel(spec, dir);
  const key = `${dir}\0${spec.collection}`;
  let entry = opened.get(key);
  if (entry?.identity !== identity) {
    if (entry) void closeQuietly(entry);
    entry = { identity, handle: safely('the vector store could not be opened', () => open(dir, spec.collection)) };
    opened.set(key, entry);
  }
  try {
    const { table } = await entry.handle;
    await table.checkoutLatest(); // another process may have written
    return table;
  } catch (error) {
    if (opened.get(key) === entry) { opened.delete(key); void closeQuietly(entry); }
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
  if (spec.ownerOnly) checkOwnerOnly([path.dirname(spec.dir), spec.dir], table);
  const dir = onDisk(() => fs.realpathSync.native(spec.dir)), realTable = onDisk(() => fs.realpathSync.native(table));
  assertNotProductionDb(dir, realProductionDataDir());
  if (!privateAllowed && (inPrivateRoot(dir) || inPrivateRoot(realTable))) throw new VectorStoreUnavailable(NOT_SAFE);
  const stats = [dir, realTable].map((folder) => onDisk(() => fs.statSync(folder)));
  const othersWrite = !privateAllowed && stats.some((stat) => (stat.mode & 0o022) !== 0); // they could plant a link to a private table inside it
  if (othersWrite || !stats.every((stat) => stat.isDirectory())) throw new VectorStoreUnavailable(NOT_SAFE);
  return { dir, identity: stats.map((stat) => `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`).join('\0') }; // an inode number alone can be used again
}

/** A link could lead to a folder something else reads. */
export function checkOwnerOnly(folders: string[], table?: string): void {
  for (const folder of [...folders, ...(table ? [table] : [])]) {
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

/** Our own errors are plain sentences. Of any other only what errorForLog keeps is logged: a parser error can repeat stored text. */
export async function safely<T>(reason: string, work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) {
    if (error instanceof VectorStoreUnavailable) throw error;
    console.warn(`[LanceStore] ${reason}: ${errorForLog(error)}`);
    throw new VectorStoreUnavailable(reason);
  }
}

async function closeQuietly(entry: Opened): Promise<void> {
  try { const { db, table } = await entry.handle; table.close(); db.close(); } catch { /* it never opened */ }
}
