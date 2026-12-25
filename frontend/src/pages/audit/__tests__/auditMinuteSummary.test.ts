/** The minute summary: op+table counts, summed rows, top 3 and a more count. */
import { expect, test } from 'bun:test';
import { groupByMinute, secondsOf, topSummary } from '../auditMinutes';
import type { AuditItem, AuditWrite } from '../auditView';
const t = (d: number, h: number, m: number, s: number) => new Date(2026, 11, d, h, m, s).getTime();
const it = (id: number, at: number, writes: AuditWrite[] = [], who = 'http'): AuditItem => ({ kind: 'entry', entry: { requestId: 'r' + id, who, at, from: at, writes, bookkeeping: false, firstId: id, lastId: id } });

test('summary aggregates op+table, top 3 plus more', () => {
  const w = (op: string, table: string, rows: number): AuditWrite => ({ op, table, rows });
  const items = [
    ...[1, 2, 3, 4].map((i) => it(i, t(20, 23, 38, i), [w('insert', 'oracle_documents', 5)])),
    it(5, t(20, 23, 38, 5), [w('update', 'settings', 1)]), it(6, t(20, 23, 38, 6), [w('update', 'settings', 1)]),
    it(7, t(20, 23, 38, 7), [w('delete', 'menu_items', 2)]), it(8, t(20, 23, 38, 8), [w('insert', 'document_access', 1), w('insert', 'document_access', 1), w('insert', 'document_access', 1)]),
  ];
  const [g] = groupByMinute(items);
  expect(g.summary[0]).toEqual({ op: 'insert', table: 'oracle_documents', count: 4, rows: 20 });
  expect(g.summary.length).toBe(4);
  const top = topSummary(g.summary);
  expect(top.shown.length).toBe(3);
  expect(top.more).toBe(1);
  expect(g.summary.find((s) => s.table === 'settings')).toEqual({ op: 'update', table: 'settings', count: 2, rows: 2 });
});
