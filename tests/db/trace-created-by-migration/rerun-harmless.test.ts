import { expect, test } from 'bun:test';
import { dbAt0059, indexes, names } from './_at0059.ts';

test('a re-run, and a database that already has the column but no ledger row, do not throw (migration repair)', () => {
  const { sqlite, upgrade } = dbAt0059();
  upgrade();
  upgrade();
  sqlite.run('DELETE FROM __drizzle_migrations WHERE created_at >= 1797598800000'); // the column and indexes are there, the ledger forgot
  expect(() => upgrade()).not.toThrow();
  expect(names(sqlite, 'trace_log').filter((n) => n === 'created_by').length).toBe(1);
  expect(indexes(sqlite)).toEqual(expect.arrayContaining(['idx_trace_tenant_session', 'idx_trace_owned_session']));
  expect(sqlite.query("SELECT COUNT(*) AS n FROM trace_log").get()).toEqual({ n: 1 });
});
