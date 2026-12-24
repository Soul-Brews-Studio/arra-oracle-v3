// The audit log read back for Studio (src/storage/audit-read.ts): one entry per request with verbs, tables and row
// counts, search bookkeeping marked, and pages by id that neither skip nor repeat a write.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { groupAudit, readAuditPage, writeOf, type AuditRow } from '@/storage/audit-read.ts';

const db = new Database(':memory:');
db.exec(`CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, who TEXT NOT NULL, what TEXT NOT NULL, "when" INTEGER NOT NULL, request_id TEXT, tenant_id TEXT);
         CREATE INDEX idx_audit_log_who ON audit_log (who);`);
const ALL = { all: true } as const;
// every row has a space: the rows from before 0061 carry none, and no read shows those (tests/storage/audit-read-scope.test.ts)
const insert = db.prepare('INSERT INTO audit_log (who, what, "when", request_id, tenant_id) VALUES (?, ?, ?, ?, ?)');
const add = { run: (...a: unknown[]) => insert.run(...a, 'default') };
let t = 1_000_000;
const search = (req: string) => {
  for (let i = 0; i < 3; i++) { add.run('http', 'update "oracle_documents" set "usage_count" = "oracle_documents"."usage_count" + ? where "id" = ?', t++, req); add.run('http', 'insert into "document_access" ("id") values (?)', t++, req); }
  add.run('http', 'insert into "search_log" ("query") values (?)', t++, req);
};
add.run('http', 'insert into "settings" ("key", "value") values (?, ?) on conflict do update set "value" = ?', t++, 'r-settings');
search('r-search-1');
add.run('mcp', 'update "menu_items" set "label" = ? where "id" = ?', t++, 'r-menu');
add.run('mcp', 'update "menu_items" set "label" = ? where "id" = ?', t++, 'r-menu');
add.run('system', 'delete from "oracle_documents" where "id" = ?', t++, null);
search('r-search-2');

test('statements: verb and table, never values', () => {
  expect(writeOf('insert or ignore into "tenants" ("id") values (?)')).toEqual({ op: 'insert', table: 'tenants', usage: false });
  expect(writeOf('update "oracle_documents" set "usage_count" = ?')).toEqual({ op: 'update', table: 'oracle_documents', usage: true });
  expect(writeOf('delete from "main"."audit_x" where 1')).toMatchObject({ op: 'delete', table: 'audit_x' });
});

test('one entry per request, newest first, with row counts; a search is bookkeeping, a menu edit is not', () => {
  const { entries, next } = readAuditPage(db, ALL);
  expect(next).toBeNull();
  expect(entries.map((e) => [e.requestId, e.who, e.bookkeeping])).toEqual([
    ['r-search-2', 'http', true], [null, 'system', false], ['r-menu', 'mcp', false], ['r-search-1', 'http', true], ['r-settings', 'http', false],
  ]);
  expect(entries[2].writes).toEqual([{ op: 'update', table: 'menu_items', rows: 2 }]);
  expect(entries[0].writes).toEqual([
    { op: 'insert', table: 'search_log', rows: 1 }, { op: 'insert', table: 'document_access', rows: 3 }, { op: 'update', table: 'oracle_documents', rows: 3 },
  ]);
});

test('who narrows; pages chain by `next` without skipping or repeating a write', () => {
  expect(readAuditPage(db, ALL, { who: 'mcp' }).entries.map((e) => e.requestId)).toEqual(['r-menu']);
  const seen: string[] = [];
  let before: number | undefined, pages = 0;
  do { const p = readAuditPage(db, ALL, { before, limit: 2 }); seen.push(...p.entries.map((e) => `${e.requestId}`)); before = p.next ?? undefined; pages++; } while (before && pages < 10);
  expect(seen).toEqual(['r-search-2', 'null', 'r-menu', 'r-search-1', 'r-settings']);
});

test('rows without a request id group by who and minute', () => {
  const rows: AuditRow[] = [
    { id: 3, who: 'system', what: 'insert into "a" values (?)', when: 120_000, request_id: null },
    { id: 2, who: 'system', what: 'insert into "a" values (?)', when: 119_000, request_id: null },
    { id: 1, who: 'system', what: 'insert into "a" values (?)', when: 50_000, request_id: null },
  ];
  expect(groupAudit(rows).map((e) => [e.firstId, e.lastId])).toEqual([[3, 3], [2, 2], [1, 1]]);   // minutes 2, 1, 0
  const sameMinute = rows.map((r) => ({ ...r, when: 60_000 + r.id }));
  expect(groupAudit(sameMinute)).toMatchObject([{ firstId: 1, lastId: 3, writes: [{ op: 'insert', table: 'a', rows: 3 }] }]);
});
