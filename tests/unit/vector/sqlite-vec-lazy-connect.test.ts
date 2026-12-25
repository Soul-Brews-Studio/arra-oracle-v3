/**
 * A sqlite-vec store that nobody pre-connected still answers. Each HTTP /mcp session builds its own store and only the
 * stdio entry point pre-connects, so on m6 (sqlite-vec primary) every MCP vector search failed with
 * "sqlite-vec not connected" and silently fell back to FTS. The LanceDB adapter already connected on first use.
 */
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

const dir = mkdtempSync(join(tmpdir(), 'sqlite-vec-lazy-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const embedder: EmbeddingProvider = {
  name: 'unit-embedder',
  dimensions: 3,
  model: 'unit-model',
  async embed(texts: string[]) {
    return texts.map((text) => (text.includes('alpha') ? [1, 0, 0] : [0, 1, 0]));
  },
};

describe('sqlite-vec connects on first use', () => {
  test('a store that was never connected writes and queries', async () => {
    const dbPath = join(dir, 'vectors.db');
    await new SqliteVecAdapter('lazy_unit', dbPath, embedder).addDocuments([
      { id: 'a', document: 'alpha note', metadata: { type: 'learning' } },
      { id: 'b', document: 'beta note', metadata: { type: 'learning' } },
    ]);

    const fresh = new SqliteVecAdapter('lazy_unit', dbPath, embedder);   // like a new /mcp session: no connect()
    const result = await fresh.query('alpha', 1);
    expect(result.ids).toEqual(['a']);
    await fresh.close();
  });
});
