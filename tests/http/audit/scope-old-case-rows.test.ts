// Audit entries an earlier build stored under another case of the space id are the space's own; another space does not see them (#3388).
import { afterAll, expect, test } from 'bun:test';
import { ask, clear, dbMod, ids } from './audit-kit.ts';

afterAll(clear);

test('blue, under any case of its id, sees the entry stored as Blue; default does not', async () => {
  dbMod.sqlite.prepare('INSERT INTO audit_log (who, what, "when", request_id, tenant_id) VALUES (?, ?, ?, ?, ?)').run('http', 'insert into "settings" ("key") values (?)', 9, 'req-old-case', 'Blue');
  dbMod.forgetSpaceSpellingsForTests?.();
  expect(ids((await ask({ 'X-Oracle-Tenant': 'blue', 'X-Oracle-Tenant-Token': 'tok-blue' })).body)).toEqual(['req-blue', 'req-old-case']);
  expect(ids((await ask({ 'X-Oracle-Tenant': 'BLUE', 'X-Oracle-Tenant-Token': 'tok-blue' })).body)).toEqual(['req-blue', 'req-old-case']);
  expect(ids((await ask({ 'X-Oracle-Tenant-Token': 'tok-default' })).body)).toEqual(['req-default']);
});
