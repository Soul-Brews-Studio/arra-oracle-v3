import { expect, test } from 'bun:test';
import { dbAt0059, names } from './_at0059.ts';

test('a database at 0059 gains a nullable created_by; its old rows are NULL', () => {
  const { sqlite, upgrade } = dbAt0059();
  expect(names(sqlite, 'trace_log')).not.toContain('created_by');
  upgrade();
  expect(names(sqlite, 'trace_log')).toContain('created_by');
  const col = (sqlite.query("SELECT \"notnull\" AS nn, dflt_value AS d FROM pragma_table_info('trace_log') WHERE name = 'created_by'").get()) as { nn: number; d: unknown };
  expect(col).toEqual({ nn: 0, d: null });
  expect(sqlite.query("SELECT trace_id, created_by FROM trace_log").all()).toEqual([{ trace_id: 'old-1', created_by: null }]);
});
