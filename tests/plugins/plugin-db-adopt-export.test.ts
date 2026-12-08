import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { count, openCoreDb, writeDbPlugin } from './_plugin-db-fixture.ts';

// The export plugin (#3146) adopts core's export_jobs in place: its 0000_adopt.sql is core's DDL with IF NOT EXISTS.
const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-export-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const EXPORT_ADOPT_SQL = `CREATE TABLE IF NOT EXISTS export_jobs (
  id text PRIMARY KEY NOT NULL, collection text NOT NULL, format text NOT NULL, timestamp integer NOT NULL, status text NOT NULL,
  tenant_id text DEFAULT 'default' NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_export_jobs_timestamp ON export_jobs (timestamp);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_export_jobs_tenant_timestamp ON export_jobs (tenant_id, timestamp);
`;
const EXPORT = { tables: ['export_jobs'], adopts: ['export_jobs'], migrations: { '0000_adopt': EXPORT_ADOPT_SQL } };

async function boot(sqlite: ReturnType<typeof openCoreDb>, dir: string) {
  const runtime = await loadUnifiedPlugins({ dirs: [dir], db: { sqlite, migrate: true } });
  await runtime.init();
  return runtime;
}

describe('the export plugin adopts export_jobs in place (#3146)', () => {
  test('rows and both indexes survive, the ledger and the owner row are written, core journal is untouched', async () => {
    const dir = mkdtempSync(join(tmp, 'a-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    sqlite.prepare('INSERT INTO export_jobs (id, collection, format, timestamp, status, tenant_id) VALUES (?, ?, ?, ?, ?, ?)').run('job-1', 'oracle_documents', 'json', 1_800_000_000_000, 'completed', 'acme');
    writeDbPlugin(join(dir, 'plugins'), 'export', EXPORT);
    const journalBefore = sqlite.prepare('SELECT * FROM __drizzle_migrations ORDER BY id').all();
    const rowsBefore = sqlite.prepare('SELECT * FROM export_jobs').all();
    const sqlBefore = sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE tbl_name = 'export_jobs' ORDER BY name").all();

    const runtime = await boot(sqlite, join(dir, 'plugins'));

    expect(runtime.pluginStatuses()).toEqual([{ name: 'export', status: 'ok' }]);
    expect(sqlite.prepare('SELECT * FROM export_jobs').all()).toEqual(rowsBefore);
    expect(count(sqlite, '__plugin_export_migrations')).toBe(1);
    expect(sqlite.prepare('SELECT table_name, plugin FROM plugin_tables').all()).toEqual([{ table_name: 'export_jobs', plugin: 'export' }]);
    expect(sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE tbl_name = 'export_jobs' ORDER BY name").all()).toEqual(sqlBefore);
    expect(sqlite.prepare('SELECT * FROM __drizzle_migrations ORDER BY id').all()).toEqual(journalBefore);
  });

  test('an empty export_jobs (the live state) adopts too, and a second boot changes nothing', async () => {
    const dir = mkdtempSync(join(tmp, 'b-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    writeDbPlugin(join(dir, 'plugins'), 'export', EXPORT);
    await boot(sqlite, join(dir, 'plugins'));
    const owners = sqlite.prepare('SELECT * FROM plugin_tables').all();

    await boot(sqlite, join(dir, 'plugins'));

    expect(count(sqlite, 'export_jobs')).toBe(0);
    expect(count(sqlite, '__plugin_export_migrations')).toBe(1);
    expect(sqlite.prepare('SELECT * FROM plugin_tables').all()).toEqual(owners);
  });

  test('a plugin that touches another core table in its migration is still refused', async () => {
    const dir = mkdtempSync(join(tmp, 'c-'));
    const sqlite = openCoreDb(join(dir, 'oracle.db'));
    writeDbPlugin(join(dir, 'plugins'), 'export', { ...EXPORT, migrations: { '0000_adopt': `${EXPORT_ADOPT_SQL}\n--> statement-breakpoint\nDELETE FROM oracle_documents;` } });

    const runtime = await boot(sqlite, join(dir, 'plugins'));

    expect(runtime.pluginStatuses()[0]).toMatchObject({ status: 'degraded' });
    expect(sqlite.prepare('SELECT count(*) AS n FROM plugin_tables').get()).toEqual({ n: 0 });
  });
});
