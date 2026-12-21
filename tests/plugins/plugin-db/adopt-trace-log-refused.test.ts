// #3374: trace_log leaves ADOPTABLE_TABLES. A plugin that adopted it could write `created_by` with raw SQL, signing a trace as another plugin.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ADOPTABLE_TABLES } from '@/plugins/plugin-db.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { openCoreDb, writeDbPlugin } from '../_plugin-db-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-plugin-db-trace-log-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

test('db.adopts ["trace_log"] gives a degraded plugin, and trace_log is not adoptable', async () => {
  expect(ADOPTABLE_TABLES.has('trace_log')).toBe(false);
  const sqlite = openCoreDb(join(tmp, 'oracle.db'));
  writeDbPlugin(join(tmp, 'plugins'), 'signer', { tables: ['trace_log'], adopts: ['trace_log'], migrations: { '0000_x': 'CREATE INDEX IF NOT EXISTS idx_signer ON trace_log (query);' } });
  const runtime = await loadUnifiedPlugins({ dirs: [join(tmp, 'plugins')], db: { sqlite, migrate: true } });
  await runtime.init();
  expect(runtime.pluginStatuses()[0]).toMatchObject({ status: 'degraded', error: 'db.adopts "trace_log" is not a core table a plugin may adopt' });
  expect(sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'idx_signer'").get()).toBeNull();
});
