import { expect, test } from 'bun:test';
import { dbAt0059, indexes } from './_at0059.ts';

test('it adds (tenant_id, session_id) and the partial unique index on created_by IS NOT NULL', () => {
  const { sqlite, upgrade } = dbAt0059();
  upgrade();
  expect(indexes(sqlite)).toEqual(expect.arrayContaining(['idx_trace_tenant_session', 'idx_trace_owned_session']));
  const cols = (name: string) => (sqlite.query(`SELECT name FROM pragma_index_info('${name}')`).all() as Array<{ name: string }>).map((c) => c.name);
  expect(cols('idx_trace_tenant_session')).toEqual(['tenant_id', 'session_id']);
  expect(cols('idx_trace_owned_session')).toEqual(['tenant_id', 'session_id']);
  const sql = (sqlite.query("SELECT sql FROM sqlite_master WHERE name = 'idx_trace_owned_session'").get() as { sql: string }).sql;
  expect(sql).toMatch(/UNIQUE INDEX/i);
  expect(sql).toMatch(/WHERE created_by IS NOT NULL/i);
});
