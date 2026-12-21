// wantsTrace: oracle_search saves a trace for trace: true or the string 'true', and for nothing else.
import { expect, test } from 'bun:test';
import { wantsTrace } from '@/trace/from-search.ts';

test('true and "true" ask for a trace', () => {
  expect([true, 'true'].map(wantsTrace)).toEqual([true, true]);
  expect([false, 'false', undefined, 1, 'yes', ''].map(wantsTrace)).toEqual([false, false, false, false, false, false]);
});
