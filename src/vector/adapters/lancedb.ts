import type { VectorStoreAdapter, VectorDocument, VectorQueryResult, EmbeddingProvider } from '../types.ts';
import { buildLanceRows } from './lancedb-rows.ts';

const LIST_PREFIX_CHUNK = 50;

export class LanceDBAdapter implements VectorStoreAdapter {
  readonly name = 'lancedb';
  private db: any = null;
  private table: any = null;
  private dbPath: string;
  private collectionName: string;
  private embedder: EmbeddingProvider;

  constructor(collectionName: string, dbPath: string, embedder: EmbeddingProvider) {
    this.collectionName = collectionName;
    this.dbPath = dbPath;
    this.embedder = embedder;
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
    this.db = null;
    this.table = null;
    console.error('[LanceDB] Closed');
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
    for (const id of ids) await this.table.delete(`id = '${id.replaceAll("'", "''")}'`);
    console.error(`[LanceDB] Deleted ${ids.length} documents`);
  }

  /** `table.optimize()`: merges the one-fragment-per-write tail (#3185). The default prune keeps versions younger than 7 days, so a sibling process's open handle stays valid. */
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
  }

  async query(text: string, limit: number = 10, where?: Record<string, any>): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    const [queryEmbedding] = await this.embedder.embed([text], 'query');

    // Fetch extra results if filtering in JS (metadata is stored as string, not binary)
    const fetchLimit = where ? limit * 3 : limit;
    const results = await this.table.search(queryEmbedding).distanceType('cosine').limit(fetchLimit).toArray();

    // Filter metadata in JavaScript (LanceDB json_extract requires LargeBinary, not Utf8)
    let filtered = results;
    if (where) {
      filtered = results.filter((r: any) => {
        const meta = JSON.parse(r.metadata || '{}');
        return Object.entries(where).every(([k, v]) => meta[k] === v);
      }).slice(0, limit);
    }

    return this.rowsToQueryResult(filtered);
  }

  async queryById(id: string, nResults: number = 5): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();

    // Get the document's vector using filter query (not vector search)
    const rows = await this.table.query().where(`id = '${id}'`).limit(1).toArray();
    if (rows.length === 0) {
      throw new Error(`No embedding found for document: ${id}`);
    }

    const vector = Array.from(rows[0].vector);
    const results = await this.table.search(vector).distanceType('cosine').limit(nResults + 1).toArray();
    const filtered = results.filter((r: any) => r.id !== id).slice(0, nResults);
    return this.rowsToQueryResult(filtered);
  }

  async queryByVector(vector: number[], nResults: number = 5): Promise<VectorQueryResult> {
    if (!this.table) await this.ensureCollection();
    await this.checkoutLatest();
    const results = await this.table.search(vector).distanceType('cosine').limit(nResults).toArray();
    return this.rowsToQueryResult(results);
  }

  async getStats(): Promise<{ count: number }> {
    if (!this.table) {
      if (!this.db) {
        try { await this.connect(); } catch {}
      }
      // Try to open existing table
      if (this.db) {
        try {
          const tableNames = await this.db.tableNames();
          if (tableNames.includes(this.collectionName)) {
            this.table = await this.db.openTable(this.collectionName);
          }
        } catch {}
      }
      if (!this.table) return { count: 0 };
    }
    await this.checkoutLatest();
    try {
      const count = await this.table.countRows();
      return { count };
    } catch {
      return { count: 0 };
    }
  }

  async getCollectionInfo(): Promise<{ count: number; name: string }> {
    const stats = await this.getStats();
    return { count: stats.count, name: this.collectionName };
  }

  async listIdsByPrefix(prefixes: string[]): Promise<string[]> {
    if (prefixes.length === 0) return [];
    if (!this.table) {
      if (!this.db) await this.connect();
      const names: string[] = await this.db.tableNames();
      if (!names.includes(this.collectionName)) return [];
      this.table = await this.db.openTable(this.collectionName);
    }
    await this.checkoutLatest();
    const out = new Set<string>();
    // starts_with, not LIKE: ids contain `_` and `%`, which LIKE would treat as
    // wildcards. Chunked so the filter string stays bounded.
    for (let i = 0; i < prefixes.length; i += LIST_PREFIX_CHUNK) {
      const chunk = prefixes.slice(i, i + LIST_PREFIX_CHUNK);
      const where = chunk.map((p) => `starts_with(id, '${p.replaceAll("'", "''")}')`).join(' OR ');
      const rows = await this.table.query().where(where).select(['id']).toArray();
      for (const row of rows) {
        const id = String(row.id);
        if (chunk.some((p) => id.startsWith(p))) out.add(id);
      }
    }
    return [...out];
  }

  async getAllEmbeddings(limit: number = 5000): Promise<{ ids: string[]; embeddings: number[][]; metadatas: any[]; documents: string[] }> {
    if (!this.table) return { ids: [], documents: [], embeddings: [], metadatas: [] };
    await this.checkoutLatest();

    const rows = await this.table.query().limit(limit).toArray();

    return {
      ids: rows.map((r: any) => r.id),
      documents: rows.map((r: any) => r.text),
      embeddings: rows.map((r: any) => Array.from(r.vector)),
      metadatas: rows.map((r: any) => JSON.parse(r.metadata || '{}')),
    };
  }

  async getAllMetadata(limit: number = 5000): Promise<{ ids: string[]; metadatas: any[] }> {
    if (!this.table) return { ids: [], metadatas: [] };
    await this.checkoutLatest();
    const rows = await this.table.query().select(['id', 'metadata']).limit(limit).toArray();
    return { ids: rows.map((r: any) => r.id), metadatas: rows.map((r: any) => JSON.parse(r.metadata || '{}')) };
  }
}
