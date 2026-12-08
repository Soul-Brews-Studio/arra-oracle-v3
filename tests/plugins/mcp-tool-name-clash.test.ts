// #3157: a plugin tool named like a core MCP tool is dropped loudly: a warning, and a degraded reason on that plugin.
import { expect, test } from 'bun:test';
import '@/tools/mcp-manifest.ts'; // every process that serves tools has loaded core's manifest, which fills the reserved names
import { pluginFixture } from '../mcp/support/remote-plugins.ts';

test('a clashing tool is skipped, warned about and shown on the plugin status; its other tools are served', async () => {
  const fixture = pluginFixture('zzclash', [{ name: 'oracle_search' }, { name: 'zz_clash_ok' }]);
  const warnings: string[] = [];
  try {
    const runtime = await fixture.load({ warn: (message) => warnings.push(message) });
    expect(runtime.mcpTools.map((tool) => tool.name)).toEqual(['zz_clash_ok']);
    expect(warnings.some((message) => message.includes('oracle_search') && message.includes('core'))).toBe(true);
    const status = runtime.pluginStatuses().find((entry) => entry.name === 'zzclash');
    expect(status?.status).toBe('degraded');
    expect(status?.error).toContain('mcpTools.oracle_search');
    expect((await runtime.callMcpTool('oracle_search', {}) as { ok: boolean }).ok).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test('a plugin without a clash stays ok', async () => {
  const fixture = pluginFixture('zzfine', [{ name: 'zz_fine' }]);
  try {
    const runtime = await fixture.load();
    expect(runtime.pluginStatuses().find((entry) => entry.name === 'zzfine')?.status).toBe('ok');
  } finally {
    fixture.cleanup();
  }
});

test('the degraded reason survives the init that follows the load', async () => {
  const fixture = pluginFixture('zzclash', [{ name: 'oracle_read' }]);
  try {
    const runtime = await fixture.load();
    await runtime.init();
    expect(runtime.pluginStatuses().find((entry) => entry.name === 'zzclash')?.status).toBe('degraded');
  } finally {
    fixture.cleanup();
  }
});
