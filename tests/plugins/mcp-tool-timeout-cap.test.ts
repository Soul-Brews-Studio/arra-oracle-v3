// #3157: remote MCP caps a plugin tool's own timeoutMs; without a cap the tool keeps its own.
import { expect, test } from 'bun:test';
import { pluginFixture } from '../mcp/support/remote-plugins.ts';

test('callMcpTool cuts a call at maxTimeoutMs even when the tool allows longer', async () => {
  const fixture = pluginFixture('zzslow', [{ name: 'zz_slow', handler: 'slow', timeoutMs: 60_000 }]);
  try {
    const runtime = await fixture.load();
    const capped = await runtime.callMcpTool('zz_slow', {}, { maxTimeoutMs: 50 }) as { ok: boolean; error?: string };
    expect(capped.ok).toBe(false);
    expect(String(capped.error)).toContain('timed out');
    expect(await runtime.callMcpTool('zz_slow', {})).toEqual({ body: { done: true } });
  } finally {
    fixture.cleanup();
  }
});

test('a cap above the tool timeout does not raise it', async () => {
  const fixture = pluginFixture('zzslow', [{ name: 'zz_slow', handler: 'slow', timeoutMs: 50 }]);
  try {
    const runtime = await fixture.load();
    const result = await runtime.callMcpTool('zz_slow', {}, { maxTimeoutMs: 120_000 }) as { ok: boolean; error?: string };
    expect(result.ok).toBe(false);
  } finally {
    fixture.cleanup();
  }
});
