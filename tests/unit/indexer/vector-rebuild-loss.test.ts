/**
 * #2954: a force rebuild must not lose documents silently.
 * - a store that drops rows without throwing is caught by the exact id diff;
 * - a failed batch's chunks are not recorded in the manifest, so the next run retries them;
 * - an embedder that returns fewer vectors than texts fails the batch instead of writing junk.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase, type DatabaseConnection } from '@/db/index.ts';
import type { VectorDocument, VectorStoreAdapter } from '@/vector/types.ts';
import { buildLanceRows } from '@/vector/adapters/lancedb-rows.ts';
import { applyVectorIndexPlan, loadVectorIndexManifest, planVectorIndex, writeVectorIndexManifest } from '@/indexer/vector-index-manifest.ts';
import { verifyVectorIndex } from '@/indexer/vector-index-verify.ts';

const open: Array<{ conn: DatabaseConnection; dir: string }> = [];
afterEach(() => { for (const item of open.splice(0)) { item.conn.storage.close(); rmSync(item.dir, { recursive: true, force: true }); } });

describe('force rebuild document loss (#2954)', () => {
  test('a store that silently drops a row is reported missing by the id diff', async () => {
    const store = fakeStore((batch) => batch.filter((d) => d.id !== 'b'));
    const plan = planVectorIndex([doc('a'), doc('b'), doc('c')], new Map(), 'nomic', { force: true });
    const applied = await applyVectorIndexPlan(store, plan, { replaceBaseline: true, batchSize: 2 });
    expect(applied.errors).toBe(0); // the store raised nothing — this is the silent case

    const verified = await verifyVectorIndex(store, plan.docs.map((d) => d.id));
    expect(verified).toEqual({ checked: true, missingIds: ['b'] });
  });

  test('chunks of a failed batch are left out of the manifest and re-planned next run', async () => {
    const conn = freshDb();
    const store = fakeStore();
    let calls = 0;
    const add = store.addDocuments;
    store.addDocuments = async (batch) => { calls += 1; if (calls === 1) throw new Error('boom'); return add(batch); };
    const plan = planVectorIndex([doc('a'), doc('b'), doc('c')], new Map(), 'nomic');
    const applied = await applyVectorIndexPlan(store, plan, { replaceBaseline: true, batchSize: 1 });
    expect(applied.failedIds).toEqual(['b']);

    writeVectorIndexManifest(conn.db, plan, applied.failedIds);
    const next = planVectorIndex([doc('a'), doc('b'), doc('c')], loadVectorIndexManifest(conn.db, 'nomic'), 'nomic');
    expect(next.changedDocs.map((d) => d.id)).toEqual(['b']);
  });

  test('buildLanceRows rejects an embedder that returns fewer vectors than texts', async () => {
    const short = { name: 'short', dimensions: 2, embed: async (t: string[]) => t.slice(1).map(() => [0.1, 0.2]) };
    await expect(buildLanceRows([doc('a'), doc('b')], short)).rejects.toThrow('usable vectors');
  });
});

function doc(id: string): VectorDocument {
  return { id, document: `text ${id}`, metadata: { type: 'learning', source_file: `ψ/${id}.md`, concepts: '[]' } };
}
function freshDb(): DatabaseConnection {
  const dir = mkdtempSync(join(tmpdir(), 'arra-rebuild-loss-'));
  const conn = createDatabase(join(dir, 'oracle.db'));
  open.push({ conn, dir });
  return conn;
}
function fakeStore(keep: (batch: VectorDocument[]) => VectorDocument[] = (b) => b): VectorStoreAdapter {
  const docs: VectorDocument[] = [];
  return {
    name: 'fake', connect: async () => {}, close: async () => {}, ensureCollection: async () => {},
    deleteCollection: async () => { docs.splice(0); },
    addDocuments: async (next) => { docs.push(...keep(next)); },
    replaceDocuments: async (next) => { docs.splice(0); docs.push(...keep(next)); },
    deleteDocuments: async () => {},
    query: async () => ({ ids: [], documents: [], distances: [], metadatas: [] }),
    queryById: async () => ({ ids: [], documents: [], distances: [], metadatas: [] }),
    getStats: async () => ({ count: docs.length }),
    getCollectionInfo: async () => ({ count: docs.length, name: 'fake' }),
    getAllMetadata: async (limit = 5000) => ({ ids: docs.slice(0, limit).map((d) => d.id), metadatas: docs.slice(0, limit).map((d) => d.metadata) }),
  };
}
