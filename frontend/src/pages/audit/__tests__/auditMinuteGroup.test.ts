/** Entries of one minute share one group; groups stay newest first (auditMinutes.ts). */
import { expect, test } from 'bun:test';
import { groupByMinute, secondsOf, topSummary } from '../auditMinutes';
import type { AuditItem, AuditWrite } from '../auditView';
const t = (d: number, h: number, m: number, s: number) => new Date(2026, 11, d, h, m, s).getTime();
const it = (id: number, at: number, writes: AuditWrite[] = [], who = 'http'): AuditItem => ({ kind: 'entry', entry: { requestId: 'r' + id, who, at, from: at, writes, bookkeeping: false, firstId: id, lastId: id } });

test('one minute, one group, newest first', () => {
  const g = groupByMinute([it(5, t(20, 23, 39, 1)), it(4, t(20, 23, 38, 23)), it(3, t(20, 23, 38, 22)), it(2, t(20, 23, 37, 59), [], 'mcp')]);
  expect(g.map((x) => [x.label, x.count])).toEqual([['23:39', 1], ['23:38', 2], ['23:37', 1]]);
  expect(g[1].items.length).toBe(2);
  expect(g[2].who).toEqual({ mcp: 1 });
});
