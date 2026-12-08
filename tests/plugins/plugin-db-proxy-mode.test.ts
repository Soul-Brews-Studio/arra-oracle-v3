/** ORACLE_API proxy mode: the stdio MCP process never opens the local SQLite file (regression of #3132 / #3133, CI group tests/unit/tools). */
import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMcpPluginRuntime } from '@/mcp/plugin-runtime.ts';
import { PLUGIN_DB_PROXY_MODE } from '@/plugins/plugin-db.ts';
import { writeDbPlugin } from './_plugin-db-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-proxy-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function writePlain(base: string, name: string, host?: { needs: string[] }): void {
  const dir = join(base, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({
    name, version: '1.0.0', entry: './index.ts', config: { color: 'blue' }, ...(host ? { host } : {}),
    mcpTools: [{ name: `${name.replaceAll('-', '_')}_cfg`, description: 'config', inputSchema: { type: 'object' }, handler: 'cfg' }],
  }));
  writeFileSync(join(dir, 'index.ts'), 'export function cfg(ctx) { return { ok: true, body: { config: ctx.host.config.get(), seen: ctx.config } }; }\n');
}

describe('proxyMode runtime (ORACLE_API set)', () => {
  test('loading, init and calls never create the database; a plugin that needs it answers a clear error', async () => {
    const dbPath = join(tmp, 'oracle.db');
    const prevDb = process.env.ORACLE_DB_PATH;
    process.env.ORACLE_DB_PATH = dbPath;
    const plugins = join(tmp, 'plugins');
    writeDbPlugin(plugins, 'notes-box', { tables: ['notes_box_items'], migrations: { '0000_items': 'CREATE TABLE IF NOT EXISTS notes_box_items (id integer PRIMARY KEY);' } });
    writePlain(plugins, 'plain-cfg');
    writePlain(plugins, 'wants-settings', { needs: ['settings'] });
    try {
      const mcp = createMcpPluginRuntime({ dirs: [plugins], proxyMode: true, watch: false, warn: () => {} });
      const runtime = await mcp.ready;
      await runtime.init();

      expect(await runtime.callMcpTool('plain_cfg_cfg')).toEqual({ ok: true, body: { config: { color: 'blue' }, seen: { color: 'blue' } } });
      expect(await runtime.callMcpTool('notes_box_ping')).toMatchObject({ ok: false, status: 503, error: PLUGIN_DB_PROXY_MODE });
      expect(await runtime.callMcpTool('wants_settings_cfg')).toMatchObject({ ok: false, error: PLUGIN_DB_PROXY_MODE });
      expect(runtime.pluginStatuses().find((s) => s.name === 'plain-cfg')).toEqual({ name: 'plain-cfg', status: 'ok' });
      expect(runtime.pluginStatuses().find((s) => s.name === 'notes-box')).toMatchObject({ status: 'degraded', error: PLUGIN_DB_PROXY_MODE });
      expect(existsSync(dbPath)).toBe(false);
      mcp.close();
    } finally {
      if (prevDb === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = prevDb;
    }
  });
});
