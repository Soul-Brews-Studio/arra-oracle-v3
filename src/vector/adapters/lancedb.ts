import type { VectorStoreAdapter, VectorDocument, VectorQueryResult, EmbeddingProvider } from '../types.ts';
import { buildLanceRows } from './lancedb-rows.ts';
import { CLOSE_WAIT_MS, counted, InFlight, StoreClosing } from '../lance-inflight.ts';
import { allEmbeddings, allMetadata, documentsByIds, metadataByIds, rowsToQueryResult, searchByEmbedding, searchNearId } from './lancedb-read.ts';
import { compactTable, listIdsByPrefixIn, maybeRunVersionCleanup, runningCleanup, runVersionCleanup, versionCleanupConfig } from './lancedb-versions.ts';
export { resetVersionCleanupStateForTests, versionCleanupConfig } from './lancedb-versions.ts';

const DELETE_CHUNK = 500;
/** What works on the handle: a close waits for these. */
export const HANDLE_METHODS = ['connect', 'ensureCollection', 'deleteCollection', 'deleteDocuments', 'cleanupVersions', 'compact', 'addDocuments', 'replaceDocuments',
  'query', 'queryById', 'queryByVector', 'getStatsStrict', 'listIdsByPrefix', 'getAllEmbeddings', 'getAllMetadata', 'getMetadataByIds', 'getDocumentsByIds'];

export class LanceDBAdapter implements VectorStoreAdapter {
  readonly name = 'lancedb';
  private db: any = null;
  private table: any = null;

  private readonly inFlight = new InFlight();
  /** How long a close waits for the work on the handle before it leaves it open. */
  closeWaitMs = CLOSE_WAIT_MS;

  constructor(private collectionName: string, private dbPath: string, private embedder: EmbeddingProvider) {
    counted(this, this.inFlight, HANDLE_METHODS);
  }

  async connect(): Promise<void> {
    if (this.db) return;

    const lancedb = await import('@lancedb/lancedb');
    this.db = await lancedb.connect(this.dbPath);
    console.log('[LanceDB] Connected to local DB');
  }

  /** Closes when nothing is at work on the handle, a running version cleanup too; work that comes meanwhile waits (lance-inflight.ts). */
  async close(): Promise<void> {
    const closed = await this.inFlight.close(() => {
      try { this.table?.close?.(); } catch {}
      // Close the native connection too: without it handles and caches lived until GC (BL-503: 853 connects vs 424 closes).
      try { if (this.db?.isOpen?.() !== false) this.db?.close?.(); } catch {}
      this.db = this.table = null;
      console.error('[LanceDB] Closed');
    }, this.closeWaitMs);
    if (!closed) console.warn(`[LanceDB] ${this.collectionName} is still working after ${this.closeWaitMs} ms: left open, closed when it is done`);
  }

  async ensureCollection(): Promise<void> {
    if (!this.db) await this.connect();

    const tableNames = await this.db.tableNames();
    if (tableNames.includes(this.collectionName)) {
      this.table = await this.db.openTable(this.collectionName);
    } else {
      const dims = this.embedder.dimensions;
      this.table = await this.db.createTable(this.collectionName, [{
        id: '__init__',
        text: '',
        metadata: '{}',
        vector: new Array(dims).fill(0),
      }]);
      await this.table.delete('id = "__init__"');
    }

    const count = await this.table.countRows().then((rows: number) => ` (${rows} items)`, () => '');
    console.error(`[LanceDB] Vector collection ready${count}`);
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
    await this.connect(); // a close may have come between the caller's connect and this
    await runningCleanup(this.cleanupKey, this.closeWaitMs); // a table is not dropped under its own cleanup

    try {
      await this.db.dropTable(this.collectionName);
      this.table = null;
      console.error('[LanceDB] Vector collection deleted');
    } catch (e) {
      console.warn('[LanceDB] deleteCollection failed:', e instanceof Error ? e.message : String(e));
    }
  }

  async deleteDocuments(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    // One commit per chunk, not per id: each delete is a new table version, and a
    // per-id loop is what grew the entity sidecar to ~200k versions (BL-503).
    for (let i = 0; i < ids.length; i += DELETE_CHUNK) {
      const list = ids.slice(i, i + DELETE_CHUNK).map((id) => `'${id.replaceAll("'", "''")}'`).join(', ');
      await this.table.delete(`id IN (${list})`);
    }
    console.error(`[LanceDB] Deleted ${ids.length} documents`);
    void this.maybeCleanupVersions();
  }

  private get cleanupKey(): string { return `${this.dbPath}::${this.collectionName}`; }

  /** The table, opened if it exists (null if not), checked out at its latest version. */
  private async openTableIfExists(): Promise<any | null> {
    if (!this.table) {
      if (!this.db) await this.connect();
      const names: string[] = await this.db.tableNames();
      if (!names.includes(this.collectionName)) return null;
      this.table = await this.db.openTable(this.collectionName);
    }
    await this.checkoutLatest();
    return this.table;
  }

  /** Prune table versions older than `olderThanMs` (and compact); never throws (lancedb-versions.ts). */
  cleanupVersions(olderThanMs = versionCleanupConfig().olderThanMs): Promise<boolean> {
    return runVersionCleanup(this.cleanupKey, this.collectionName, () => this.openTableIfExists(), olderThanMs);
  }

  /** Run cleanupVersions if this table has not been cleaned within the interval. */
  maybeCleanupVersions(): Promise<boolean> {
    if (this.inFlight.isClosing) return Promise.resolve(false);
    return maybeRunVersionCleanup(this.cleanupKey, () => this.cleanupVersions());
  }

  /** `table.optimize()`: merges the one-fragment-per-write tail (#3185). The default prune keeps versions younger than 7 days, so a sibling process's open handle stays valid. */
  async compact(): Promise<{ before?: number; after?: number }> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    return compactTable(this.table);
  }

  async addDocuments(docs: VectorDocument[]): Promise<void> {
    if (docs.length === 0) return;
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();

    const { rows, reused } = await buildLanceRows(docs, this.embedder);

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
    await this.table
      .mergeInsert('id')
      .whenMatchedUpdateAll()
      .whenNotMatchedInsertAll()
      .execute(rows);
    console.error(`[LanceDB] Upserted ${docs.length} documents${reused > 0 ? ` (${reused} with precomputed vectors)` : ''}`);
    void this.maybeCleanupVersions();
  }

  async replaceDocuments(docs: VectorDocument[]): Promise<void> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();

    if (docs.length === 0) {
      await this.table.delete('id IS NOT NULL');
      console.error('[LanceDB] Replaced collection with 0 documents');
      return;
    }

    const { rows, reused } = await buildLanceRows(docs, this.embedder);

    await this.table.add(rows, { mode: 'overwrite' });
    console.error(`[LanceDB] Replaced collection with ${docs.length} documents${reused > 0 ? ` (${reused} with precomputed vectors)` : ''}`);
    void this.maybeCleanupVersions();
  }

  async query(text: string, limit: number = 10, where?: Record<string, any>): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    const [queryEmbedding] = await this.embedder.embed([text], 'query');
    return rowsToQueryResult(await searchByEmbedding(this.table, queryEmbedding, limit, where));
  }

  async queryById(id: string, nResults: number = 5): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    return rowsToQueryResult(await searchNearId(this.table, id, nResults));
  }

  async queryByVector(vector: number[], nResults: number = 5): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    const results = await this.table.search(vector).distanceType('cosine').limit(nResults).toArray();
    return rowsToQueryResult(results);
  }

  async getStats(): Promise<{ count: number }> {
    try { return await this.getStatsStrict(); } catch (error) {
      if (error instanceof StoreClosing) throw error; // never 0 for a store that could not be asked
      return { count: 0 };
    }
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

  async getAllEmbeddings(limit: number = 5000): Promise<{ ids: string[]; embeddings: number[][]; metadatas: any[]; documents: string[] }> {
    const table = await this.openTableIfExists(); // a handle a close has just dropped is opened again: never read as empty
    return table ? allEmbeddings(table, limit) : { ids: [], documents: [], embeddings: [], metadatas: [] };
  }

  async getAllMetadata(limit: number = 5000): Promise<{ ids: string[]; metadatas: any[] }> {
    const table = await this.openTableIfExists();
    return table ? allMetadata(table, limit) : { ids: [], metadatas: [] };
  }

  async getMetadataByIds(ids: string[]): Promise<{ ids: string[]; metadatas: any[] }> {
    const table = ids.length ? await this.openTableIfExists() : null;
    return table ? metadataByIds(table, ids) : { ids: [], metadatas: [] };
  }

  async getDocumentsByIds(ids: string[]): Promise<{ ids: string[]; documents: string[]; metadatas: unknown[] }> {
    const table = ids.length ? await this.openTableIfExists() : null;
    return table ? documentsByIds(table, ids) : { ids: [], documents: [], metadatas: [] };
  }
}
