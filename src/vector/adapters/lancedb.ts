import type { VectorStoreAdapter, VectorDocument, VectorQueryResult, EmbeddingProvider } from '../types.ts';
import { refusePrivatePlace } from '../private-root.ts';
import { removeUnchangedRows, type ExpectedRow } from './unchanged.ts';
import { buildLanceRows } from './lancedb-rows.ts';
import { allEmbeddings, allMetadata, metadataByIds, searchByEmbedding, searchNearId } from './lancedb-read.ts';

import { listIdsByPrefixIn, maybeRunVersionCleanup, runVersionCleanup, versionCleanupConfig } from './lancedb-versions.ts';
export { resetVersionCleanupStateForTests, versionCleanupConfig } from './lancedb-versions.ts';

const DELETE_CHUNK = 500;

export class LanceDBAdapter implements VectorStoreAdapter {
  readonly name = 'lancedb';
  private db: any = null;
  private table: any = null;

  constructor(private collectionName: string, private dbPath: string, private embedder: EmbeddingProvider) {}

  async connect(): Promise<void> {
    if (this.db) return;

    refusePrivatePlace(this.dbPath, this.collectionName); // before connect, which makes the folder (#3436)
    const lancedb = await import('@lancedb/lancedb');
    this.db = await lancedb.connect(this.dbPath);
    console.log('[LanceDB] Connected to local DB');
  }

  async close(): Promise<void> {
    try {
      if (this.table && typeof this.table.close === 'function') this.table.close();
    } catch {}
    // Close the native connection too: dropping the reference left its handles alive until GC (BL-503).
    try {
      if (this.db && typeof this.db.close === 'function' && this.db.isOpen?.() !== false) this.db.close();
    } catch {}
    this.db = null;
    this.table = null;
    console.error('[LanceDB] Closed');
  }

  async ensureCollection(): Promise<void> {
    if (!this.db) await this.connect();

    refusePrivatePlace(this.dbPath, this.collectionName);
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
      refusePrivatePlace(this.dbPath, this.collectionName);
      this.table = await this.db.openTable(this.collectionName);
    }
  }

  private rowsToQueryResult(rows: any[]): VectorQueryResult {
    return {
      ids: rows.map((r: any) => r.id), documents: rows.map((r: any) => r.text),
      distances: rows.map((r: any) => r._distance ?? 0), metadatas: rows.map((r: any) => JSON.parse(r.metadata || '{}')),
    };
  }

  async deleteCollection(): Promise<void> {
    if (!this.db) throw new Error('LanceDB not connected');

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
    // One commit per chunk: a per-id loop grew the entity sidecar to ~200k versions (BL-503).
    for (let i = 0; i < ids.length; i += DELETE_CHUNK) {
      const list = ids.slice(i, i + DELETE_CHUNK).map((id) => `'${id.replaceAll("'", "''")}'`).join(', ');
      await this.table.delete(`id IN (${list})`);
    }
    console.error(`[LanceDB] Deleted ${ids.length} documents`);
    void this.maybeCleanupVersions();
  }

  /** Removes each row only while it is still what `expected` says (unchanged.ts). Returns how many went. */
  async deleteUnchanged(expected: ExpectedRow[]): Promise<number> {
    const table = await this.openTableIfExists();
    return table ? removeUnchangedRows(table, expected) : 0;
  }

  private get cleanupKey(): string { return `${this.dbPath}::${this.collectionName}`; }

  /** The table, opened if it exists (null if not), checked out at its latest version. */
  private async openTableIfExists(): Promise<any | null> {
    if (!this.table) {
      if (!this.db) await this.connect();
      refusePrivatePlace(this.dbPath, this.collectionName);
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
    return maybeRunVersionCleanup(this.cleanupKey, () => this.cleanupVersions());
  }

  /** Merges the one-fragment-per-write tail (#3185). The default prune keeps versions younger than 7 days, for a sibling's open handle. */
  async compact(): Promise<{ before?: number; after?: number }> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    const fragments = async (): Promise<number | undefined> => {
      try { return (await this.table.stats())?.fragmentStats?.numFragments; } catch { return undefined; }
    };
    const before = await fragments();
    await this.table.optimize();
    return { before, after: await fragments() };
  }

  async addDocuments(docs: VectorDocument[]): Promise<void> {
    if (docs.length === 0) return;
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();

    const { rows, reused } = await buildLanceRows(docs, this.embedder);

    // `table.add` APPENDS: re-indexing left a second row with the same id, and search returned both (#2806).
    // `mergeInsert` is LanceDB's native atomic upsert: one round-trip, no window where the row is absent.
    //
    // Safe because ids are unique per row: chunks get `${doc.id}__chunk_${i}` (`src/indexer/chunker.ts:62`).
    // Fix by @DUMPDUMPY (#2796): atomic, and it fixes every caller of addDocuments.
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
    return this.rowsToQueryResult(await searchByEmbedding(this.table, queryEmbedding, limit, where));
  }

  async queryById(id: string, nResults: number = 5): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    return this.rowsToQueryResult(await searchNearId(this.table, id, nResults));
  }

  async queryByVector(vector: number[], nResults: number = 5): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    const results = await this.table.search(vector).distanceType('cosine').limit(nResults).toArray();
    return this.rowsToQueryResult(results);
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

  async getAllEmbeddings(limit: number = 5000): Promise<{ ids: string[]; embeddings: number[][]; metadatas: any[]; documents: string[] }> {
    if (!this.table) return { ids: [], documents: [], embeddings: [], metadatas: [] };
    await this.checkoutLatest();
    return allEmbeddings(this.table, limit);
  }

  async getAllMetadata(limit: number = 5000): Promise<{ ids: string[]; metadatas: any[] }> {
    if (!this.table) return { ids: [], metadatas: [] };
    await this.checkoutLatest();
    return allMetadata(this.table, limit);
  }

  async getMetadataByIds(ids: string[]): Promise<{ ids: string[]; metadatas: any[] }> {
    const table = ids.length ? await this.openTableIfExists() : null;
    return table ? metadataByIds(table, ids) : { ids: [], metadatas: [] };
  }
}
