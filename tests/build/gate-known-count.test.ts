/** One entry of KNOWN forgives one failure, or the count it says, never every failure of that name (#3481). */
import { expect, test } from 'bun:test';
import { judge, type Known, type Run } from '../../scripts/gate-core.ts';

const A = 'tests/x/a.test.ts';
const entry: Known = { group: 'tests/x/', file: A, name: 'broken', why: 'made up' };
const failed = `<testcase name="broken" classname="" time="0" file="${A}" line="1" assertions="1"><failure /></testcase>`;
const run = (times: number): Run => ({ group: 'tests/x/', files: [A], code: 1, report: failed.repeat(times), output: ` ${times} fail\n` });

test('a second failure of the same name is red', () => {
  expect(judge(run(1), [entry])).toMatchObject({ known: ['broken'], red: [] });
  expect(judge(run(2), [entry])).toMatchObject({ known: ['broken'], red: ['broken'] });
});

test('a count forgives that many, not more, and fewer is red', () => {
  const twice = [{ ...entry, count: 2 }];
  expect(judge(run(2), twice)).toMatchObject({ known: ['broken', 'broken'], red: [] });
  expect(judge(run(3), twice).red).toEqual(['broken']);
  expect(judge(run(1), twice).red.join()).toContain('lower its count in KNOWN');
});

test('the failures printed before a crash are counted the same way', () => {
  const crash: Run = { group: 'tests/x/', files: [A], code: 1, report: null, output: '(fail) broken\n(fail) broken\n' };
  expect(judge(crash, [entry]).red).toContain('broken');
});
