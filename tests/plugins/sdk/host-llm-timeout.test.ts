/** host.llm.ask without a signal of its own stops when the handler times out: ctx.signal is the default (#3153). */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { setHostLlmClient } from '@/plugins/sdk/llm.ts';
import { pluginDir } from '../_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-sdk-llm-timeout-'));
afterAll(() => { setHostLlmClient(null); rmSync(tmp, { recursive: true, force: true }); });

test('a handler that times out while host.llm.ask waits: the ask rejects, and the client saw the signal abort', async () => {
  let clientSignal: AbortSignal | undefined;
  setHostLlmClient(() => (_prompt, signal) => { clientSignal = signal; return new Promise(() => {}); });
  pluginDir(tmp, 'asker', { host: { needs: ['llm'] }, sdk: '^0.3.0', mcpTools: [{ name: 'asker_tool', description: 't', inputSchema: {}, handler: 'run' }] },
    `export async function run(ctx) {
  try { await ctx.host.llm.ask({ instruction: 'i', question: 'q' }); } catch (error) { globalThis.__askRejected = error?.message ?? String(error); throw error; }
}\n`);
  const runtime = await loadUnifiedPlugins({ dirs: [tmp], warn: () => {}, timeoutMs: 100 });
  expect(await runtime.callMcpTool('asker_tool')).toEqual({ ok: false, error: 'handler timed out' });
  await Bun.sleep(50);
  expect((globalThis as { __askRejected?: string }).__askRejected).toContain('timed out');
  expect(clientSignal?.aborted).toBe(true);
});
