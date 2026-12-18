/**
 * `listIdsByPrefix` lets the entity backfill check only its own batch instead of a
 * capped full-table scan (BL-503). Runs against real LanceDB in a tmp dir: the claim
 * is about how LanceDB evaluates the filter (quotes, LIKE wildcards in ids, chunking).
 */

import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import type { EmbeddingProvider, EmbedType, VectorDocument } from '@/vector/types.ts';

class FixedEmbedder implements EmbeddingProvider {
  readonly name = 'fixed';
  readonly dimensions = 8;
  async embed(texts: string[], _type?: EmbedType): Promise<number[][]> {
    return texts.map(() => Array.from({ length: 8 }, (_, j) => j * 0.01));
  }
}

const doc = (id: string): VectorDocument => ({
  id,
  document: id,
  metadata: { type: 'entity' },
  vector: Array.from({ length: 8 }, (_, j) => j * 0.02),
});

const TMP_BASE = path.join(os.tmpdir(), `oracle-prefix-${process.pid}`);

describe('LanceDB listIdsByPrefix', () => {
  let adapter: LanceDBAdapter;

  beforeAll(async () => {
    fs.mkdirSync(TMP_BASE, { recursive: true });
    adapter = new LanceDBAdapter('prefix_test', TMP_BASE, new FixedEmbedder());
    await adapter.connect();
    await adapter.ensureCollection();
    const ids = [
      'a:entity:x', 'a:entity:y', 'ab:entity:z', 'a_b:entity:q', 'aXb:entity:w',
      "o'brien:entity:k", '100%:entity:p', '1000:entity:p',
      ...Array.from({ length: 130 }, (_, i) => `bulk-${i}:entity:e`),
    ];
    await adapter.addDocuments(ids.map(doc));
  });

  afterAll(async () => {
    await adapter.close();
    fs.rmSync(TMP_BASE, { recursive: true, force: true });
  });

  it('returns exactly the rows under each prefix', async () => {
    const ids = await adapter.listIdsByPrefix(['a:entity:', "o'brien:entity:"]);
    expect(ids.sort()).toEqual(['a:entity:x', 'a:entity:y', "o'brien:entity:k"]);
  });

  it('treats LIKE wildcards in ids literally', async () => {
    expect(await adapter.listIdsByPrefix(['a_b:entity:'])).toEqual(['a_b:entity:q']);
    expect(await adapter.listIdsByPrefix(['100%:entity:'])).toEqual(['100%:entity:p']);
  });

  it('handles more prefixes than one filter chunk', async () => {
    const prefixes = Array.from({ length: 130 }, (_, i) => `bulk-${i}:entity:`);
    const ids = await adapter.listIdsByPrefix(prefixes);
    expect(ids.length).toBe(130);
  });

  it('returns nothing for no prefixes or a missing table', async () => {
    expect(await adapter.listIdsByPrefix([])).toEqual([]);
    const empty = new LanceDBAdapter('never_created', TMP_BASE, new FixedEmbedder());
    await empty.connect();
    expect(await empty.listIdsByPrefix(['a:entity:'])).toEqual([]);
    await empty.close();
  });
});
