/**
 * `getAllMetadata` is the projected read the entity backfill uses (#3116): ids + metadata,
 * never the vector column. Real LanceDB in a tmp dir — the claim is about the Arrow projection.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import type { EmbeddingProvider, VectorDocument } from '@/vector/types.ts';

class FixedEmbedder implements EmbeddingProvider {
  readonly name = 'fixed';
  readonly dimensions = 8;
  async embed(texts: string[]): Promise<number[][]> { return texts.map(() => Array(8).fill(0.1)); }
}
const doc = (id: string, src: string): VectorDocument => ({
  id, document: `text ${id}`, metadata: { source_doc_id: src, type: 'entity' }, vector: Array(8).fill(0.2),
});
const TMP = path.join(os.tmpdir(), `oracle-meta-read-${process.pid}`);

describe('LanceDB getAllMetadata', () => {
  let adapter: LanceDBAdapter;
  beforeAll(async () => {
    fs.mkdirSync(TMP, { recursive: true });
    adapter = new LanceDBAdapter('meta_read', TMP, new FixedEmbedder());
    await adapter.connect(); await adapter.ensureCollection();
    await adapter.addDocuments([doc('d1:entity:a', 'd1'), doc('d2:entity:b', 'd2')]);
  });
  afterAll(async () => {
    try { await adapter.close(); } catch { /* best effort */ }
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* best effort */ }
  });

  it('returns ids and parsed metadata, no vectors or text', async () => {
    const out = await adapter.getAllMetadata();
    expect(Object.keys(out).sort()).toEqual(['ids', 'metadatas']);
    expect(out.ids.sort()).toEqual(['d1:entity:a', 'd2:entity:b']);
    expect(out.metadatas.map((m) => m.source_doc_id).sort()).toEqual(['d1', 'd2']);
  });

  it('honours the limit', async () => {
    expect((await adapter.getAllMetadata(1)).ids).toHaveLength(1);
  });
});
