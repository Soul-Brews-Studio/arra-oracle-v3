import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sqlite as coreSqlite } from '@/db/index.ts';
import { createMcpPluginRuntime } from '@/mcp/plugin-runtime.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { count, FORUM_ADOPT_SQL, openCoreDb, seedForum, tableExists, writeDbPlugin } from './_plugin-db-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-mcp-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const FORUM = { tables: ['forum_threads', 'forum_messages'], adopts: ['forum_threads', 'forum_messages'], migrations: { '0000_adopt': FORUM_ADOPT_SQL } };
const NOTES = { tables: ['notes_box_items'], migrations: { '0000_items': 'CREATE TABLE IF NOT EXISTS notes_box_items (id integer PRIMARY KEY);' } };

describe('the stdio MCP process never migrates (#3132)', () => {
  test('init() with migrate:false runs no migration and the plugin tool answers "plugin db not migrated"', async () => {
    const dir = mkdtempSync(join(tmp, 'a-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    writeDbPlugin(join(dir, 'plugins'), 'notes-box', NOTES);

    const runtime = await loadUnifiedPlugins({ dirs: [join(dir, 'plugins')], db: { sqlite, migrate: false } });
    await runtime.init(); // what the MCP hot reload calls

    expect(tableExists(sqlite, 'notes_box_items')).toBe(false);
    expect(tableExists(sqlite, '__plugin_notes_box_migrations')).toBe(false);
    expect(sqlite.prepare('SELECT count(*) AS n FROM plugin_tables').get()).toEqual({ n: 0 });
    expect(await runtime.callMcpTool('notes_box_ping')).toMatchObject({ ok: false, error: 'plugin db not migrated' });
    expect(runtime.pluginStatuses()).toEqual([{ name: 'notes-box', status: 'degraded', error: 'plugin db not migrated' }]);
  });

  test('once the server has migrated, the MCP process finds the ledger complete and runs the tool', async () => {
    const dir = mkdtempSync(join(tmp, 'b-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    seedForum(sqlite);
    writeDbPlugin(join(dir, 'plugins'), 'forum-fixture', FORUM);

    const server = await loadUnifiedPlugins({ dirs: [join(dir, 'plugins')], db: { sqlite, migrate: true } });
    await server.init();
    const mcp = await loadUnifiedPlugins({ dirs: [join(dir, 'plugins')], db: { sqlite, migrate: false } });
    await mcp.init();

    expect(mcp.pluginStatuses()).toEqual([{ name: 'forum-fixture', status: 'ok' }]);
    expect(await mcp.callMcpTool('forum_fixture_ping')).toEqual({ ok: true, body: { pong: true } });
    expect(count(sqlite, '__plugin_forum_fixture_migrations')).toBe(1);
  });

  test('a ledger with fewer rows than the plugin has migrations is not migrated (a newer plugin version, an older server run)', async () => {
    const dir = mkdtempSync(join(tmp, 'c-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    const plugins = join(dir, 'plugins');
    writeDbPlugin(plugins, 'notes-box', NOTES);
    await (await loadUnifiedPlugins({ dirs: [plugins], db: { sqlite, migrate: true } })).init();
    writeDbPlugin(plugins, 'notes-box', { ...NOTES, migrations: { ...NOTES.migrations, '0001_more': 'ALTER TABLE notes_box_items ADD COLUMN tag text;' } });

    const mcp = await loadUnifiedPlugins({ dirs: [plugins], db: { sqlite, migrate: false } });
    await mcp.init();

    expect(await mcp.callMcpTool('notes_box_ping')).toMatchObject({ ok: false, error: 'plugin db not migrated' });
  });

  test('createMcpPluginRuntime (what src/mcp/server.ts starts) loads with migrate:false', async () => {
    const dir = mkdtempSync(join(tmp, 'd-'));
    writeDbPlugin(join(dir, 'plugins'), 'mcp-notes-box', { tables: ['mcp_notes_box_items'], migrations: { '0000_items': 'CREATE TABLE IF NOT EXISTS mcp_notes_box_items (id integer PRIMARY KEY);' } });

    const mcp = createMcpPluginRuntime({ dirs: [join(dir, 'plugins')], watch: false });
    const runtime = await mcp.ready;
    await runtime.init();

    expect(tableExists(coreSqlite, 'mcp_notes_box_items')).toBe(false);
    expect(tableExists(coreSqlite, '__plugin_mcp_notes_box_migrations')).toBe(false);
    expect(await runtime.callMcpTool('mcp_notes_box_ping')).toMatchObject({ ok: false, error: 'plugin db not migrated' });
    mcp.close();
  });
});
