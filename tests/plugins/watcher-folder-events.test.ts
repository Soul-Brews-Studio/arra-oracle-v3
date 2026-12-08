/**
 * #3154: fs.watch reports a plugin folder that is moved in or out (mv, `git clone` into .installing-* then rename, the
 * installer's .removed) as the folder's own name, with no plugin.json event after it. Those must reload; a file inside
 * a plugin folder, or an installer's dot folder, must not. And every reload of the runtime (watcher or runtime.reload())
 * tells the catalog listener that the folders are read again.
 */
import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setUnifiedRescanListener } from '@/plugins/unified-discovery.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { watchPluginManifests, type PluginWatchFn } from '@/plugins/watcher.ts';

const temps: string[] = [];
afterEach(() => { setUnifiedRescanListener(null); for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true }); });

async function reloadsFor(filenames: Array<string | null>): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), 'arra-watch-folder-'));
  temps.push(dir);
  let emit: Parameters<PluginWatchFn>[2] | undefined;
  let reloads = 0;
  const watcher = watchPluginManifests({
    dirs: [dir], debounceMs: 1,
    watch: (_path, _options, listener) => { emit = listener; return { close: () => undefined }; },
    loader: async () => ({ reload: async () => undefined }) as never,
    onReload: () => { reloads += 1; },
  });
  for (const name of filenames) { emit!('rename', name); await Bun.sleep(15); }
  watcher.close();
  return reloads;
}

test('a folder moved in or out reloads, one level down or deeper', async () => {
  expect(await reloadsFor(['hot'])).toBe(1);
  expect(await reloadsFor(['hot', 'hot/plugin.json'])).toBe(2);
});

test('a file inside a plugin folder, and an installer dot folder, do not reload', async () => {
  expect(await reloadsFor(['hot/hot.mjs', 'hot/src/page.mjs', '.installing-x', '.removed', '.removed/hot-1'])).toBe(0);
});

test('every read of the plugin folders, by the watcher or runtime.reload(), calls the rescan listener', async () => {
  let calls = 0;
  setUnifiedRescanListener(() => { calls += 1; });
  const dir = mkdtempSync(join(tmpdir(), 'arra-rescan-'));
  temps.push(dir);
  const runtime = await loadUnifiedPlugins({ dirs: [dir] });
  expect(calls).toBe(1);
  await runtime.reload();
  expect(calls).toBe(2);
});
