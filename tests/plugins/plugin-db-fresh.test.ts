import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { count, openCoreDb, tableExists, writeDbPlugin } from './_plugin-db-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-fresh-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const NOTES = {
  tables: ['notes_box_items'],
  migrations: {
    '0000_items': 'CREATE TABLE IF NOT EXISTS notes_box_items (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, body text NOT NULL);\n--> statement-breakpoint\nCREATE INDEX IF NOT EXISTS idx_notes_box_body ON notes_box_items (body);',
    '0001_add_tag': 'ALTER TABLE notes_box_items ADD COLUMN tag text;',
  },
};

describe('a plugin with its own tables (#3132)', () => {
  test('fresh DB: its tables come from its own migrations, in its own ledger; core journal is byte-identical', async () => {
    const dir = mkdtempSync(join(tmp, 'a-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    const journalBefore = JSON.stringify(sqlite.prepare('SELECT * FROM __drizzle_migrations ORDER BY id').all());
    expect(tableExists(sqlite, 'notes_box_items')).toBe(false);
    writeDbPlugin(join(dir, 'plugins'), 'notes-box', NOTES);

    const runtime = await loadUnifiedPlugins({ dirs: [join(dir, 'plugins')], db: { sqlite, migrate: true } });
    await runtime.init();

    expect(runtime.pluginStatuses()).toEqual([{ name: 'notes-box', status: 'ok' }]);
    expect(tableExists(sqlite, 'notes_box_items')).toBe(true);
    expect(sqlite.prepare('PRAGMA table_info(notes_box_items)').all().map((c: any) => c.name)).toEqual(['id', 'body', 'tag']);
    expect(count(sqlite, '__plugin_notes_box_migrations')).toBe(2);
    expect(sqlite.prepare('SELECT table_name, plugin FROM plugin_tables').all()).toEqual([{ table_name: 'notes_box_items', plugin: 'notes-box' }]);
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM __drizzle_migrations ORDER BY id').all())).toBe(journalBefore);
  });

  test('uninstall then reinstall keeps the rows and runs nothing again', async () => {
    const dir = mkdtempSync(join(tmp, 'b-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    const plugins = join(dir, 'plugins');
    const pluginDir = writeDbPlugin(plugins, 'notes-box', NOTES);
    let runtime = await loadUnifiedPlugins({ dirs: [plugins], db: { sqlite, migrate: true } });
    await runtime.init();
    sqlite.prepare('INSERT INTO notes_box_items (body) VALUES (?)').run('keep me');

    renameSync(pluginDir, join(dir, 'removed')); // what uninstallPlugin does: the folder moves, the tables stay
    runtime = await loadUnifiedPlugins({ dirs: [plugins], db: { sqlite, migrate: true } });
    await runtime.init();
    expect(runtime.pluginStatuses()).toEqual([]);
    expect(count(sqlite, 'notes_box_items')).toBe(1);

    renameSync(join(dir, 'removed'), pluginDir);
    runtime = await loadUnifiedPlugins({ dirs: [plugins], db: { sqlite, migrate: true } });
    await runtime.init();
    expect(runtime.pluginStatuses()).toEqual([{ name: 'notes-box', status: 'ok' }]);
    expect(sqlite.prepare('SELECT body FROM notes_box_items').all()).toEqual([{ body: 'keep me' }]);
    expect(count(sqlite, '__plugin_notes_box_migrations')).toBe(2);
  });

  test('a plugin that has a db block but no db context (CLI, tests) neither migrates nor is blocked', async () => {
    const dir = mkdtempSync(join(tmp, 'c-'));
    writeDbPlugin(join(dir, 'plugins'), 'notes-box', NOTES);
    const runtime = await loadUnifiedPlugins({ dirs: [join(dir, 'plugins')] });
    await runtime.init();
    expect(runtime.pluginStatuses()).toEqual([{ name: 'notes-box', status: 'ok' }]);
    expect(await runtime.callMcpTool('notes_box_ping')).toEqual({ ok: true, body: { pong: true } });
  });
});
