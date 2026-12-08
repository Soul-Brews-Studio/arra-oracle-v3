import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { count, FORUM_ADOPT_SQL, openCoreDb, seedForum, writeDbPlugin } from './_plugin-db-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-adopt-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const FORUM = { tables: ['forum_threads', 'forum_messages'], adopts: ['forum_threads', 'forum_messages'], migrations: { '0000_adopt': FORUM_ADOPT_SQL } };

async function boot(sqlite: ReturnType<typeof openCoreDb>, dir: string) {
  const runtime = await loadUnifiedPlugins({ dirs: [dir], db: { sqlite, migrate: true } });
  await runtime.init();
  return runtime;
}

describe('a plugin adopts core tables in place (#3132)', () => {
  test('rows survive, the ledger and the owner rows are written, core journal is untouched', async () => {
    const dir = mkdtempSync(join(tmp, 'a-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    seedForum(sqlite);
    writeDbPlugin(join(dir, 'plugins'), 'forum-fixture', FORUM);
    const journalBefore = sqlite.prepare('SELECT * FROM __drizzle_migrations ORDER BY id').all();
    const threadsBefore = sqlite.prepare('SELECT * FROM forum_threads ORDER BY id').all();

    const runtime = await boot(sqlite, join(dir, 'plugins'));

    expect(runtime.pluginStatuses()).toEqual([{ name: 'forum-fixture', status: 'ok' }]);
    expect(count(sqlite, 'forum_threads')).toBe(2);
    expect(count(sqlite, 'forum_messages')).toBe(2);
    expect(sqlite.prepare('SELECT * FROM forum_threads ORDER BY id').all()).toEqual(threadsBefore);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(count(sqlite, '__plugin_forum_fixture_migrations')).toBe(1);
    expect(sqlite.prepare('SELECT table_name, plugin FROM plugin_tables ORDER BY table_name').all())
      .toEqual([{ table_name: 'forum_messages', plugin: 'forum-fixture' }, { table_name: 'forum_threads', plugin: 'forum-fixture' }]);
    expect(sqlite.prepare('SELECT * FROM __drizzle_migrations ORDER BY id').all()).toEqual(journalBefore);
  });

  test('a second boot is a no-op: no new ledger row, the owner rows keep their time', async () => {
    const dir = mkdtempSync(join(tmp, 'b-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    seedForum(sqlite);
    writeDbPlugin(join(dir, 'plugins'), 'forum-fixture', FORUM);
    await boot(sqlite, join(dir, 'plugins'));
    const owners = sqlite.prepare('SELECT * FROM plugin_tables ORDER BY table_name').all();

    await boot(sqlite, join(dir, 'plugins'));

    expect(count(sqlite, '__plugin_forum_fixture_migrations')).toBe(1);
    expect(sqlite.prepare('SELECT * FROM plugin_tables ORDER BY table_name').all()).toEqual(owners);
    expect(count(sqlite, 'forum_threads')).toBe(2);
  });

  test('adopting a core table that is not on the adoptable list is refused', async () => {
    const dir = mkdtempSync(join(tmp, 'c-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    writeDbPlugin(join(dir, 'plugins'), 'grabber', { tables: ['oracle_documents'], adopts: ['oracle_documents'], migrations: { '0000_x': 'CREATE INDEX IF NOT EXISTS idx_grab ON oracle_documents (id);' } });

    const runtime = await boot(sqlite, join(dir, 'plugins'));

    expect(runtime.pluginStatuses()[0]).toMatchObject({ status: 'degraded', error: expect.stringContaining('may adopt') });
    expect(sqlite.prepare('SELECT count(*) AS n FROM plugin_tables').get()).toEqual({ n: 0 });
  });

  test('adopting a table core does not have is refused, not silently created', async () => {
    const dir = mkdtempSync(join(tmp, 'd-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    sqlite.run('DROP TABLE schedule'); // a DB where the table is gone
    writeDbPlugin(join(dir, 'plugins'), 'sched', { tables: ['schedule'], adopts: ['schedule'], migrations: { '0000_adopt': 'CREATE TABLE IF NOT EXISTS schedule (id integer PRIMARY KEY);' } });

    const runtime = await boot(sqlite, join(dir, 'plugins'));

    expect(runtime.pluginStatuses()[0]).toMatchObject({ status: 'degraded', error: 'db.adopts "schedule" does not exist in core\'s schema' });
  });
});
