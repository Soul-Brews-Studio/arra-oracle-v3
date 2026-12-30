import { expect, test } from 'bun:test';
import { dbAt0059, indexes, MIGRATION_0060, T1_0060 } from './_at0059.ts';

test('a ledger that already holds t1\'s 0060 (another `when`), with its column but not our indexes, still ends with both indexes', () => {
  const { sqlite, upgrade } = dbAt0059();
  sqlite.exec('ALTER TABLE trace_log ADD COLUMN created_by text'); // what t1\'s own 0060 did
  sqlite.run("INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('t1-hash', ?)", [T1_0060]);
  expect(T1_0060).not.toBe(MIGRATION_0060);
  upgrade();
  expect(indexes(sqlite)).toEqual(expect.arrayContaining(['idx_trace_tenant_session', 'idx_trace_owned_session']));
  expect(sqlite.query('SELECT COUNT(*) AS n FROM __drizzle_migrations WHERE created_at = ?').get(MIGRATION_0060)).toEqual({ n: 1 });
});
