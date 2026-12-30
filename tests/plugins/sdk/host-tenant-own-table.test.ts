// `host.tenant.where(alias)` on the table of notes leaves out the rows that are closed. A plugin's own table has the same row numbers for other things: none of its rows may be missing.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { clear, dbMod, runWithTenant } from '@tests/_support/move-notes-kit.ts';
import { closeFirst, closedAmong } from '@/indexer/closed-notes.ts';
import { createHostTenant } from '@/plugins/sdk/members.ts';

const { sqlite } = dbMod, { where } = createHostTenant();
beforeEach(() => {
  clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; sqlite.exec('DROP TABLE IF EXISTS zz_findings; CREATE TABLE zz_findings (what TEXT, tenant_id TEXT)');
  for (let i = 0; i < 6; i += 1) {
    sqlite.query("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id, created_by) VALUES (?, 'learning', ?, '[]', 1, 1, 1, 'default', 'indexer')").run(`page_${i}`, `ψ/memory/learnings/page_${i}.md`);
    sqlite.query("INSERT INTO zz_findings VALUES (?, 'default')").run(`finding ${i}`);
  }
  closedAmong(sqlite, []); closeFirst(sqlite, ['page_1', 'page_3']);
});
afterAll(() => { sqlite.exec('DROP TABLE IF EXISTS zz_findings'); });

const asked = (table: string, column: string, alias?: string) => runWithTenant('default', () => {
  const { clause, params } = where(alias), name = alias ?? 'd';
  return (sqlite.query(`SELECT ${name}.${column} AS it FROM ${table} ${name === table ? '' : name} WHERE 1 = 1 ${clause} ORDER BY 1`).all(...params) as Array<{ it: string }>).map(({ it }) => it);
});

test('the notes, under each name core gives their table: without the closed ones', () => {
  for (const alias of [undefined, 'd', 'oracle_documents']) expect([alias, asked('oracle_documents', 'id', alias)]).toEqual([alias, ['page_0', 'page_2', 'page_4', 'page_5']]);
});

test('a table of the plugin\'s own, under any other name: every row of the space', () => {
  const all = Array.from({ length: 6 }, (_, i) => `finding ${i}`);
  for (const alias of ['f', 'zz_findings']) expect([alias, asked('zz_findings', 'what', alias), runWithTenant('default', () => where(alias))]).toEqual([alias, all, { clause: `AND ${alias}.tenant_id = ?`, params: ['default'] }]);
});
