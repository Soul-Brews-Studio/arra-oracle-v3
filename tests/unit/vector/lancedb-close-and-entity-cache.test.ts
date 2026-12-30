/**
 * BL-503: the server logged 853 LanceDB connects against 424 closes. close()
 * dropped its references but never closed the native connection, and entity
 * search opened a fresh connection on every query. Native handles and caches
 * then piled up until the server wedged.
 */

import { describe, it, expect, afterEach } from 'bun:test';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { closeCachedVectorStores, getEntityStoreForPreset } from '@/vector/factory.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import type { EmbeddingProvider, EmbedType } from '@/vector/types.ts';

class FixedEmbedder implements EmbeddingProvider {
  readonly name = 'fixed';
  readonly dimensions = 8;
  async embed(texts: string[], _type?: EmbedType): Promise<number[][]> {
    return texts.map(() => Array.from({ length: 8 }, (_, j) => j * 0.01));
  }
}

const dirs: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-close-')); dirs.push(d); return d; };

afterEach(async () => {
  await closeCachedVectorStores();
  while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('LanceDB close and entity store reuse', () => {
  it('close() closes the native connection', async () => {
    const adapter = new LanceDBAdapter('close_test', tmp(), new FixedEmbedder());
    await adapter.connect();
    const native = (adapter as unknown as { db: { isOpen(): boolean } }).db;
    expect(native.isOpen()).toBe(true);

    await adapter.close();

    expect(native.isOpen()).toBe(false);
  });

  it('entity search reuses one store per entity collection until the cache is closed', async () => {
    const preset = { collection: 'cache_test', model: 'fixed', dataPath: tmp() };
    const first = getEntityStoreForPreset(preset);
    const second = getEntityStoreForPreset(preset);
    const other = getEntityStoreForPreset({ ...preset, collection: 'cache_test_other' });

    expect(second).toBe(first);
    expect(other).not.toBe(first);
    expect(first.name).toBe('lancedb');

    expect(runWithTenant('tenant-x', () => getEntityStoreForPreset(preset))).not.toBe(first);

    await closeCachedVectorStores();
    expect(getEntityStoreForPreset(preset)).not.toBe(first);
  });
});
