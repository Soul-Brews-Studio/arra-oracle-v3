/** Writes outside any request (indexer, jobs) are audited only when asked: includeSystem or ORACLE_AUDIT_SYSTEM=1. */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { auditLog, createAuditLogObserver } from '../../src/storage/audit-log.ts';
import { runWithDbRequestContext } from '../../src/middleware/db-context.ts';

function harness(includeSystem?: boolean) {
  const sqlite = new Database(':memory:');
  sqlite.run('CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, who TEXT NOT NULL, what TEXT NOT NULL, "when" INTEGER NOT NULL, request_id TEXT)');
  const db = drizzle(sqlite, { schema: { auditLog } });
  return { observe: createAuditLogObserver(db, { includeSystem, now: () => 1 }), rows: () => db.select().from(auditLog).all() };
}

test('a system write is skipped by default; a request write is kept', () => {
  const h = harness();
  h.observe('insert into "oracle_documents" values (?)', []);
  runWithDbRequestContext('req-1', () => h.observe('update "settings" set value = ?', []));
  expect(h.rows().map((r) => r.who)).toEqual(['http']);
});

test('includeSystem: true audits the indexer too', () => {
  const h = harness(true);
  h.observe('insert into "oracle_documents" values (?)', []);
  expect(h.rows().map((r) => r.who)).toEqual(['system']);
});
