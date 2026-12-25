import { expect, test } from 'bun:test';
import { dbAt0059 } from './_at0059.ts';

test('two owned rows of one (tenant, session) are refused; two unowned rows are not; another tenant is fine', () => {
  const { sqlite, upgrade } = dbAt0059();
  upgrade();
  const ins = (id: string, tenant: string, by: string | null) => sqlite.run('INSERT INTO trace_log (trace_id, tenant_id, query, session_id, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1)', [id, tenant, 'q', 'dup', by]);
  ins('a', 'relic', 'plugin:relic');
  expect(() => ins('b', 'relic', 'plugin:relic')).toThrow();
  expect(() => ins('c', 'relic', 'plugin:other')).toThrow(); // one OWNED session trace per space and session id, whoever owns it
  expect(() => ins('d', 'other', 'plugin:relic')).not.toThrow();
  ins('e', 'default', null);
  expect(() => ins('f', 'default', null)).not.toThrow();
});
