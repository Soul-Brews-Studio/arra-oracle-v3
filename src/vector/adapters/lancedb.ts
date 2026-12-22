import type { VectorStoreAdapter, VectorDocument, VectorQueryResult, EmbeddingProvider } from '../types.ts';
import type { StoredGuard } from '../adapter.ts';
import { assertSharedFolder } from '../lance-folder.ts';
import { buildLanceRows } from './lancedb-rows.ts';
import { createEmpty, isLocalStore, lastById, removeRows, replaceRows, upsertRows, writeLocked } from './lancedb-write.ts';
import { allEmbeddings, allMetadata, metadataByIds, rowsToQueryResult, searchByEmbedding, searchNearId } from './lancedb-read.ts';

import { listIdsByPrefixIn, maybeRunVersionCleanup, runVersionCleanup, versionCleanupConfig } from './lancedb-versions.ts';
export { resetVersionCleanupStateForTests, versionCleanupConfig } from './lancedb-versions.ts';

export class LanceDBAdapter implements VectorStoreAdapter {
  readonly name = 'lancedb';
  private db: any = null;
  private table: any = null;

  constructor(private collectionName: string, private dbPath: string, private embedder: EmbeddingProvider) {
    // No folder, no lock across processes: host.vector then keeps its own lock, as before.
    if (!isLocalStore(dbPath)) { this.addDocumentsGuarded = undefined; this.deleteDocumentsGuarded = undefined; }
  }

  private assertFolder(): void { if (isLocalStore(this.dbPath)) assertSharedFolder(this.dbPath, this.collectionName); }

  /** Every change of the table goes through here: the lock of the store's folder, then the newest version. */
  private async write<T>(work: () => Promise<T>): Promise<T> {
    if (!this.table) await this.ensureCollection();
    return writeLocked(this.dbPath, async () => {
      this.assertFolder();
      await this.checkoutLatest();
      return work();
    });
  }

  /** A read at the newest version. Another process may prune the one it began on: then it is asked once more. */
  private async reading<T>(read: (table: any) => Promise<T>): Promise<T> {
    await this.checkoutLatest();
    try { return await read(this.table); } catch {
      this.table = await this.db.openTable(this.collectionName);
      return read(this.table);
    }
  }

  async connect(): Promise<void> {
    if (this.db) return;

    const lancedb = await import('@lancedb/lancedb');
    this.db = await lancedb.connect(this.dbPath);
    console.log('[LanceDB] Connected to local DB');
  }

  async close(): Promise<void> {
    try {
      if (this.table && typeof this.table.close === 'function') this.table.close();
    } catch {}
    // Close the native connection too; dropping the reference alone left its
    // handles and caches alive until GC (BL-503: 853 connects vs 424 closes).
    try {
      if (this.db && typeof this.db.close === 'function' && this.db.isOpen?.() !== false) this.db.close();
    } catch {}
    this.db = null;
    this.table = null;
    console.error('[LanceDB] Closed');
  }

  async ensureCollection(): Promise<void> {
    if (!this.db) await this.connect();
    this.assertFolder();

    const exists = async () => (await this.db.tableNames()).includes(this.collectionName);
    if (await exists()) {
      this.table = await this.db.openTable(this.collectionName);
    } else {
      await writeLocked(this.dbPath, async () => { // another process may be making it right now
        this.table = await exists() ? await this.db.openTable(this.collectionName) : await createEmpty(this.db, this.collectionName, this.embedder.dimensions);
      });
    }

    try {
      const count = await this.table.countRows();
      console.error(`[LanceDB] Vector collection ready (${count} items)`);
    } catch {
      console.error('[LanceDB] Vector collection ready');
    }
  }

  private async checkoutLatest(): Promise<void> {
    if (!this.db || !this.table) return;
    try {
      if (typeof this.table.checkoutLatest === 'function') {
        await this.table.checkoutLatest();
      }
    } catch (e) {
      console.warn('[LanceDB] checkoutLatest failed, reopening table:', e instanceof Error ? e.message : String(e));
      this.table = await this.db.openTable(this.collectionName);
    }
  }

  async deleteCollection(): Promise<void> {
    if (!this.db) throw new Error('LanceDB not connected');

    try {
      await writeLocked(this.dbPath, () => this.db.dropTable(this.collectionName));
      this.table = null;
      console.error('[LanceDB] Vector collection deleted');
    } catch (e) {
      console.warn('[LanceDB] deleteCollection failed:', e instanceof Error ? e.message : String(e));
    }
  }

  /** Removed rows leave the disk too: the old versions are pruned in the same locked step (lancedb-write.ts). */
  async deleteDocuments(ids: string[], guard?: StoredGuard): Promise<void> {
    if (ids.length === 0) return;
    await this.write(() => removeRows(this.table, ids, guard));
    console.error(`[LanceDB] Deleted ${ids.length} documents`);
  }

  /** The same writes with the caller's check run under the store's lock, over what is stored then (#3388, #3458). */
  addDocumentsGuarded?(docs: VectorDocument[], guard: StoredGuard): Promise<void> { return this.addDocuments(docs, guard); }
  deleteDocumentsGuarded?(ids: string[], guard: StoredGuard): Promise<void> { return this.deleteDocuments(ids, guard); }

  private get cleanupKey(): string { return `${this.dbPath}::${this.collectionName}`; }

  /** The table, opened if it exists (null if not), checked out at its latest version. */
  private async openTableIfExists(): Promise<any | null> {
    if (!this.table) {
      if (!this.db) await this.connect();
      const names: string[] = await this.db.tableNames();
      if (!names.includes(this.collectionName)) return null;
      this.assertFolder();
      this.table = await this.db.openTable(this.collectionName);
    }
    await this.checkoutLatest();
    return this.table;
  }

  /** Prune table versions older than `olderThanMs` (and compact); never throws (lancedb-versions.ts). */
  cleanupVersions(olderThanMs = versionCleanupConfig().olderThanMs): Promise<boolean> {
    return writeLocked(this.dbPath, () => runVersionCleanup(this.cleanupKey, this.collectionName, () => this.openTableIfExists(), olderThanMs))
      .catch(() => false); // never into the write that asked for it
  }

  /** Run cleanupVersions if this table has not been cleaned within the interval. */
  maybeCleanupVersions(): Promise<boolean> {
    return maybeRunVersionCleanup(this.cleanupKey, () => this.cleanupVersions());
  }

  /** `table.optimize()`: merges the one-fragment-per-write tail (#3185). The default prune keeps versions younger than 7 days, so a sibling process's open handle stays valid. */
  async compact(): Promise<{ before?: number; after?: number }> {
    return this.write(async () => {
      const fragments = async (): Promise<number | undefined> => {
        try { return (await this.table.stats())?.fragmentStats?.numFragments; } catch { return undefined; }
      };
      const before = await fragments();
      await this.table.optimize();
      return { before, after: await fragments() };
    });
  }

  async addDocuments(docs: VectorDocument[], guard?: StoredGuard): Promise<void> {
    if (docs.length === 0) return;
    if (!this.table) await this.ensureCollection();

    const { rows, reused } = await buildLanceRows(lastById(docs), this.embedder); // embedded before the lock

    // `table.add` APPENDS, so re-indexing one document left a second row with the same id
    // and both were returned by search — one deployment grew 3,325 → 3,953 rows while trying
    // to repair corrupted entries (#2806). `mergeInsert` is LanceDB's native atomic upsert:
    // one round-trip, and no window where the row is absent.
    //
    // Safe because ids are unique per row: chunks get `${doc.id}__chunk_${i}`
    // (`src/indexer/chunker.ts:62`), so two rows never legitimately share an id.
    //
    // Fix by @DUMPDUMPY (#2796), adopted here in preference to the delete-then-add this PR
    // originally used at the daemon level — it is atomic, and it fixes every caller of
    // addDocuments rather than only the daemon.
    await this.write(() => upsertRows(this.table, rows, guard));
    console.error(`[LanceDB] Upserted ${rows.length} documents${reused > 0 ? ` (${reused} with precomputed vectors)` : ''}`);
    void this.maybeCleanupVersions();
  }

  async replaceDocuments(docs: VectorDocument[]): Promise<void> {
    if (!this.table) await this.ensureCollection();
    const { rows, reused } = docs.length ? await buildLanceRows(docs, this.embedder) : { rows: [], reused: 0 };
    await this.write(() => replaceRows(this.table, rows));
    console.error(`[LanceDB] Replaced collection with ${docs.length} documents${reused > 0 ? ` (${reused} with precomputed vectors)` : ''}`);
  }

  async query(text: string, limit: number = 10, where?: Record<string, any>): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    const [queryEmbedding] = await this.embedder.embed([text], 'query');
    return rowsToQueryResult(await this.reading((table) => searchByEmbedding(table, queryEmbedding, limit, where)));
  }

  async queryById(id: string, nResults: number = 5): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    return rowsToQueryResult(await this.reading((table) => searchNearId(table, id, nResults)));
  }

  async queryByVector(vector: number[], nResults: number = 5): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    return rowsToQueryResult(await this.reading((table) => table.search(vector).distanceType('cosine').limit(nResults).toArray()));
  }

  async getStats(): Promise<{ count: number }> {
    try { return await this.getStatsStrict(); } catch { return { count: 0 }; }
  }

  /** Like getStats, but an open error other than "no such table" throws instead of reading as 0 (purge must not take 0 for clean). */
  async getStatsStrict(): Promise<{ count: number }> {
    const table = await this.openTableIfExists();
    return { count: table ? await table.countRows() : 0 };
  }

  async getCollectionInfo(): Promise<{ count: number; name: string }> {
    const stats = await this.getStats();
    return { count: stats.count, name: this.collectionName };
  }

  async listIdsByPrefix(prefixes: string[]): Promise<string[]> {
    if (prefixes.length === 0) return [];
    const table = await this.openTableIfExists();
    return table ? listIdsByPrefixIn(table, prefixes) : [];
  }

  /** A filled collection is never read as empty because nothing had opened it yet (purge-private and export trust this). */
  async getAllEmbeddings(limit: number = 5000): Promise<{ ids: string[]; embeddings: number[][]; metadatas: any[]; documents: string[] }> {
    if (!this.db || !(await this.openTableIfExists())) return { ids: [], documents: [], embeddings: [], metadatas: [] };
    return this.reading((table) => allEmbeddings(table, limit));
  }

  async getAllMetadata(limit: number = 5000): Promise<{ ids: string[]; metadatas: any[] }> {
    if (!this.db || !(await this.openTableIfExists())) return { ids: [], metadatas: [] };
    return this.reading((table) => allMetadata(table, limit));
  }

  async getMetadataByIds(ids: string[]): Promise<{ ids: string[]; metadatas: any[] }> {
    const table = ids.length ? await this.openTableIfExists() : null;
    return table ? metadataByIds(table, ids) : { ids: [], metadatas: [] };
  }
}
