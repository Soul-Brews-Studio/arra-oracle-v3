/** The Audit page's folding and wording (src/pages/audit/auditView.ts). */
import { expect, test } from 'bun:test';
import { dayOf, foldBookkeeping, writeText, type AuditEntry } from '../auditView';

const e = (id: number, bookkeeping: boolean): AuditEntry => ({ requestId: `r${id}`, who: 'http', at: id * 1000, from: id * 1000 - 5, writes: [], bookkeeping, firstId: id, lastId: id });

test('runs of search bookkeeping fold into one line; shown, every entry stands', () => {
  const list = [e(9, true), e(8, true), e(7, false), e(6, true), e(5, false)];
  expect(foldBookkeeping(list, false).map((i) => (i.kind === 'fold' ? `fold${i.count}` : i.entry.requestId))).toEqual(['fold2', 'r7', 'fold1', 'r5']);
  const fold = foldBookkeeping(list, false)[0];
  expect(fold.kind === 'fold' && [fold.at, fold.from]).toEqual([9000, 7995]);
  expect(foldBookkeeping(list, true).length).toBe(5);
});

test('writes read as counts, verbs and tables', () => {
  expect(writeText({ op: 'update', table: 'oracle_documents', rows: 50 })).toBe('50 updates oracle_documents');
  expect(writeText({ op: 'insert', table: 'settings', rows: 1 })).toBe('1 insert settings');
  expect(writeText({ op: 'delete', table: 'menu_items', rows: 2 })).toBe('2 deletes menu_items');
  expect(writeText({ op: 'insert', table: 'document_access', rows: 50 })).toBe('50 inserts document_access');
});

test('day headers: today, yesterday, then the date', () => {
  const now = new Date(2026, 11, 8, 1, 0).getTime();
  expect(dayOf(new Date(2026, 11, 8, 0, 26).getTime(), now)).toBe('Today · Tue 8 Dec');
  expect(dayOf(new Date(2026, 11, 7, 23, 59).getTime(), now)).toBe('Yesterday · Mon 7 Dec');
  expect(dayOf(new Date(2026, 11, 5, 12, 0).getTime(), now)).toBe('Sat 5 Dec');
});
