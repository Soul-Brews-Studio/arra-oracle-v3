import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Database } from 'bun:sqlite';
import { watchPluginManifests, type PluginWatchFn } from '@/plugins/watcher.ts';
import type { UnifiedLoaderOptions } from '@/plugins/unified-loader.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-watcher-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('hot reload keeps the plugin db context (#3132)', () => {
  test('the watcher hands the same db context to every reload, or a hot-installed plugin would never migrate', async () => {
    const seen: UnifiedLoaderOptions[] = [];
    const db = { sqlite: new Database(':memory:'), migrate: true };
    const watch: PluginWatchFn = () => ({ close: () => undefined });
    const watcher = watchPluginManifests({
      dirs: [tmp], db, watch, onReload: () => undefined,
      loader: async (options) => { seen.push(options); return { init: async () => undefined } as never; },
    });
    await watcher.reload();
    watcher.close();
    expect(seen).toHaveLength(1);
    expect(seen[0].db).toBe(db);
  });
});
