/** A setting saved with oracle_plugin_set is what the next handler call sees (ctx.config and host.config.get()). */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { FIXTURES, openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let runtime: Awaited<ReturnType<typeof import('@/plugins/unified-loader.ts').loadUnifiedPlugins>>;

beforeAll(async () => {
  env = await openSdkTestDb();
  const { configureInstalledPlugins } = await import('@/catalog/installed.ts');
  configureInstalledPlugins([FIXTURES]);
  const { loadUnifiedPlugins } = await import('@/plugins/unified-loader.ts');
  runtime = await loadUnifiedPlugins({ dirs: [FIXTURES], warn: () => {} });
});
afterAll(() => env.close());

const seen = async () => (await runtime.callMcpTool('host_probe') as { body: { ctxConfig: unknown; hostConfig: unknown } }).body;

describe('plugin settings reach handlers', () => {
  test('before anything is saved: the manifest config', async () => {
    expect(await seen()).toMatchObject({ ctxConfig: { greeting: 'hello', limit: 3 }, hostConfig: { greeting: 'hello', limit: 3 } });
  });

  test('oracle_plugin_set changes it; the very next call sees it, without a reload', async () => {
    const { handlePluginSet } = await import('@/tools/plugins.ts');
    const answer = await handlePluginSet({ name: 'host-probe', config: { greeting: 'howdy' } });
    expect(answer.isError).toBeUndefined();
    expect(await seen()).toMatchObject({ ctxConfig: { greeting: 'howdy', limit: 3 }, hostConfig: { greeting: 'howdy', limit: 3 } });
  });

  test('host.config.get() reads when it is called, not when the call began', async () => {
    const { handlePluginSet } = await import('@/tools/plugins.ts');
    const running = runtime.callMcpTool('host_probe_config_twice', { pauseMs: 100 }) as Promise<{ body: { before: { greeting: string }; after: { greeting: string } } }>;
    await Bun.sleep(30);
    await handlePluginSet({ name: 'host-probe', config: { greeting: 'mid-call' } });
    const { body } = await running;
    expect(body.before.greeting).toBe('howdy');
    expect(body.after.greeting).toBe('mid-call');
  });

  test('null takes a setting back to the manifest default', async () => {
    const { handlePluginSet } = await import('@/tools/plugins.ts');
    await handlePluginSet({ name: 'host-probe', config: { greeting: null } });
    expect(await seen()).toMatchObject({ ctxConfig: { greeting: 'hello' }, hostConfig: { greeting: 'hello' } });
  });
});
