// Somebody with a space selected switches a plugin off and on. The queue worker that starts again must still find the default space's notes.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { pluginSwitch } from '@/catalog/catalog.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { TENANT_HEADER } from '@/middleware/tenant.ts';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { loadUnifiedPlugins, setUnifiedPluginSwitch, type UnifiedRuntime } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { seedSpaces, stampedStore } from '@tests/plugins/sdk/_stamped-store.ts';
import { NOTE, seen, spacesOf, until } from '@tests/plugins/server-work/_kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('arra-switch-space-');
let env: Awaited<ReturnType<typeof openSdkTestDb>>, runtime: UnifiedRuntime, server: ReturnType<typeof wrapFetchChain>;
beforeAll(async () => {
  env = await openSdkTestDb();
  seedSpaces(env.dbMod); // the space `cedar` exists
  pluginDir(dir, 'queue-worker', { host: { needs: ['tenant', 'indexing', 'vector'], write: ['indexing', 'vector'] }, lifecycle: { init: 'init', destroy: 'destroy' } }, `${NOTE}
let stopped = false, loop;
async function work(host) {
  while (!stopped) {
    note('loop', host);
    for (const job of await host.indexing.claim('m')) {
      const text = await host.indexing.docText(job.docId);
      if (text !== null) {
        const [vector] = await host.vector.embed([text], { model: 'm' });
        await (await host.vector.connect('m')).addDocuments([{ id: job.docId, document: text, metadata: {}, vector }]);
      }
      await host.indexing.complete(job.id, job.claimedAt);
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
export function init({ host }) { stopped = false; loop = work(host); return { ok: true }; }
export async function destroy() { stopped = true; await loop; return { ok: true }; }
`);
  configureInstalledPlugins([dir]); // as src/catalog/boot.ts does at server start
  setUnifiedPluginSwitch(pluginSwitch);
  runtime = await loadUnifiedPlugins({ dirs: [dir] });
  await runtime.init();
  const app = createApp({ unifiedPlugins: runtime, runtimeRef: createUnifiedRuntimeRef(runtime) });
  server = wrapFetchChain((request) => app.fetch(request));
});
afterAll(async () => {
  await runtime.stop();
  setHostVectorBackend(null);
  configureInstalledPlugins([]);
  setUnifiedPluginSwitch(null);
  env.close();
});

test.each([
  ['/api/v1/plugins/catalog/queue-worker', {}],
  ['/api/v1/plugins/catalog-switch', { names: ['queue-worker'] }],
])('POST %s with X-Oracle-Tenant: the loop runs in no space and a default note gets its vector', async (path, body) => {
  const stored = stampedStore({}), { sqlite } = env.dbMod;
  sqlite.exec('DELETE FROM indexing_jobs');
  for (const enabled of [false, true]) {
    if (enabled) seen().length = 0;
    const answer = await server(new Request(`http://localhost${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json', [TENANT_HEADER]: 'cedar' }, body: JSON.stringify({ ...body, enabled }),
    }));
    expect(await answer.json()).toMatchObject({ ok: true, reloaded: true });
    expect(runtime.pluginCount).toBe(enabled ? 1 : 0);
  }
  sqlite.exec("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES ('j1', 'doc-widget', 'm', 'c', 'pending', 0, 1)");
  const status = () => (sqlite.query("SELECT status FROM indexing_jobs WHERE id = 'j1'").get() as { status: string }).status;
  await until(() => status() === 'done');
  expect(status()).toBe('done');
  expect(stored.get('doc-widget')?.metadata.tenant_id).toBe('default');
  expect([...new Set(spacesOf('loop'))]).toEqual(['none']);
});
