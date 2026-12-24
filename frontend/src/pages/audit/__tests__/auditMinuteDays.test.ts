/** The same HH:MM on two days never merges. */
import { expect, test } from 'bun:test';
import { groupByMinute, secondsOf, topSummary } from '../auditMinutes';
import type { AuditItem, AuditWrite } from '../auditView';
const t = (d: number, h: number, m: number, s: number) => new Date(2026, 11, d, h, m, s).getTime();
const it = (id: number, at: number, writes: AuditWrite[] = [], who = 'http'): AuditItem => ({ kind: 'entry', entry: { requestId: 'r' + id, who, at, from: at, writes, bookkeeping: false, firstId: id, lastId: id } });

test('23:38 on two days gives two groups', () => {
  const g = groupByMinute([it(2, t(20, 23, 38, 5)), it(1, t(19, 23, 38, 5))]);
  expect(g.length).toBe(2);
  expect(g.map((x) => x.label)).toEqual(['23:38', '23:38']);
  expect(g[0].key).not.toBe(g[1].key);
});
