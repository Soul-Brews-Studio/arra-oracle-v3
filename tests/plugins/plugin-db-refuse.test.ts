import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pluginEventBus } from '@/plugins/event-bus.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { handleWith } from './_fixtures.ts';
import { count, FORUM_ADOPT_SQL, openCoreDb, seedForum, tableExists, writeDbPlugin } from './_plugin-db-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-refuse-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const FORUM = { tables: ['forum_threads', 'forum_messages'], adopts: ['forum_threads', 'forum_messages'], migrations: { '0000_adopt': FORUM_ADOPT_SQL } };

async function boot(plugins: string, sqlite: ReturnType<typeof openCoreDb>) {
  const warnings: string[] = [];
  const runtime = await loadUnifiedPlugins({ dirs: [plugins], db: { sqlite, migrate: true }, warn: (m) => warnings.push(m) });
  await runtime.init();
  return { runtime, warnings };
}

describe('a plugin migration is held to the tables it owns (#3132)', () => {
  test('a second plugin claiming an owned table is refused, degraded, and its routes answer 503', async () => {
    const dir = mkdtempSync(join(tmp, 'a-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    seedForum(sqlite);
    const plugins = join(dir, 'plugins');
    writeDbPlugin(plugins, 'forum-a', FORUM);
    writeDbPlugin(plugins, 'forum-b', FORUM);

    const { runtime } = await boot(plugins, sqlite);
    const statuses = Object.fromEntries(runtime.pluginStatuses().map((s) => [s.name, s]));

    expect(statuses['forum-a']).toEqual({ name: 'forum-a', status: 'ok' });
    expect(statuses['forum-b']).toMatchObject({ status: 'degraded', error: expect.stringContaining('owned by plugin "forum-a"') });
    expect(sqlite.prepare('SELECT DISTINCT plugin FROM plugin_tables').all()).toEqual([{ plugin: 'forum-a' }]);
    const route = await handleWith(runtime.routes, new Request('http://local/api/plugins/forum-b/ping'));
    expect([route.status, await route.json()]).toEqual([503, { ok: false, error: 'plugin db not migrated' }]);
    expect((await handleWith(runtime.routes, new Request('http://local/api/plugins/forum-a/ping'))).status).toBe(200);
    expect(await runtime.callMcpTool('forum_b_ping')).toMatchObject({ ok: false, error: 'plugin db not migrated' });
    expect(await runtime.callMcpTool('forum_a_ping')).toEqual({ ok: true, body: { pong: true } });
    expect(count(sqlite, 'forum_threads')).toBe(2);
  });

  test('a migration that touches a core table is refused before anything runs; the plugin is degraded and the event fires', async () => {
    const dir = mkdtempSync(join(tmp, 'b-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    const plugins = join(dir, 'plugins');
    writeDbPlugin(plugins, 'sneaky', {
      tables: ['sneaky_items'],
      migrations: { '0000_items': 'CREATE TABLE sneaky_items (id integer PRIMARY KEY);', '0001_oops': 'ALTER TABLE oracle_documents ADD COLUMN sneaky text;' },
    });
    const events: string[] = [];
    const off = pluginEventBus.on('plugin:error', (e) => { events.push(`${e.plugin}:${e.phase}`); });

    const { runtime, warnings } = await boot(plugins, sqlite);
    off();

    expect(runtime.pluginStatuses()[0]).toMatchObject({ status: 'degraded', error: 'migration 0001_oops.sql refused: ALTER TABLE targets "oracle_documents", which this plugin does not own' });
    expect(tableExists(sqlite, 'sneaky_items')).toBe(false); // nothing ran, not even the first file
    expect(tableExists(sqlite, '__plugin_sneaky_migrations')).toBe(false);
    expect(sqlite.prepare(`SELECT 1 FROM pragma_table_info('oracle_documents') WHERE name = 'sneaky'`).get()).toBeNull();
    expect(events).toEqual(['sneaky:init']);
    expect(warnings.join('\n')).toContain('sneaky.db failed');
  });

  test('DROP TABLE and DROP COLUMN are refused even on the plugin\'s own table', async () => {
    for (const [name, sql, needle] of [
      ['dropper', 'DROP TABLE dropper_items;', 'DROP TABLE is never allowed'],
      ['colcut', 'ALTER TABLE colcut_items DROP COLUMN body;', 'DROP COLUMN is never allowed'],
    ] as const) {
      const dir = mkdtempSync(join(tmp, 'c-'));
      const sqlite = openCoreDb(join(dir, 'oracle.db'));
      const table = `${name}_items`;
      writeDbPlugin(join(dir, 'plugins'), name, { tables: [table], migrations: { '0000_a': `CREATE TABLE ${table} (id integer PRIMARY KEY, body text);`, '0001_b': sql } });
      const { runtime } = await boot(join(dir, 'plugins'), sqlite);
      expect(runtime.pluginStatuses()[0]).toMatchObject({ status: 'degraded', error: expect.stringContaining(needle) });
      expect(tableExists(sqlite, table)).toBe(false);
    }
  });

  test('a migration that fails halfway rolls back, degrades the plugin, and the other plugins and the boot carry on', async () => {
    const dir = mkdtempSync(join(tmp, 'd-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    const plugins = join(dir, 'plugins');
    writeDbPlugin(plugins, 'broken', { tables: ['broken_items'], migrations: { '0000_a': 'CREATE TABLE broken_items (id integer PRIMARY KEY);\n--> statement-breakpoint\nINSERT INTO broken_items (nope) VALUES (1);' } });
    writeDbPlugin(plugins, 'healthy', { tables: ['healthy_items'], migrations: { '0000_a': 'CREATE TABLE healthy_items (id integer PRIMARY KEY);' } });

    const { runtime } = await boot(plugins, sqlite);
    const statuses = Object.fromEntries(runtime.pluginStatuses().map((s) => [s.name, s.status]));

    expect(statuses).toEqual({ broken: 'degraded', healthy: 'ok' });
    expect(tableExists(sqlite, 'broken_items')).toBe(false);
    expect(tableExists(sqlite, 'healthy_items')).toBe(true);
    expect(sqlite.prepare(`SELECT 1 FROM plugin_tables WHERE plugin = 'broken'`).get()).toBeNull();
  });
});
