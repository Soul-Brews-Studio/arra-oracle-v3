/** A test file that passes without one expect() checks nothing: the gate calls it red (#3481). */
import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { judge, NO_EXPECT, readReport, type Run } from '../../scripts/gate-core.ts';

const ROOT = resolve(import.meta.dir, '../..');
const A = 'tests/x/a.test.ts';
const one = (expects: number, state = '') => `<testcase name="n" classname="" time="0" file="${A}" line="1" assertions="${expects}"${state ? `><${state} /></testcase>` : ' />'}`;
const run = (report: string): Run => ({ group: 'tests/x/', files: [A], code: 0, report, output: ' 0 fail\n' });
const red = (report: string, noExpect: typeof NO_EXPECT = []) => judge(run(report), [], { noExpect }).red.join('\n');

test('a file whose passing tests call no expect is red; one expect anywhere in the file is enough', () => {
  expect(red(one(0) + one(0))).toContain(`${A}: passes with 0 expect() calls`);
  expect(red(one(0) + one(1))).toBe('');
  expect(red(one(0) + one(2, 'skipped'))).toContain('passes with 0 expect() calls'); // the expects of a skipped test are no proof
});

test('a listed file is allowed, and is red once it calls expect', () => {
  const listed = [{ file: A, why: 'made up' }];
  expect(red(one(0), listed)).toBe('');
  expect(red(one(1), listed)).toContain('take it off NO_EXPECT');
});

// Measured on bun 1.4.4: test.concurrent tests can lose their count, so such a file would be red, never green. None here.
test('the count comes from the report this bun writes: expects in a helper and after an await', async () => {
  const root = tempDir('arra-gate-expects-'), report = join(root, 'report.xml');
  await Bun.write(join(root, 'p.test.ts'), `import { expect, test } from 'bun:test';
const helper = () => expect(1).toBe(1);
test('none', () => {});
test('helper', () => helper());
test('later', async () => { await Bun.sleep(5); expect(1).toBe(1); expect(2).toBe(2); });
`);
  Bun.spawnSync([process.execPath, 'test', '--reporter=junit', `--reporter-outfile=${report}`, './p.test.ts'], { cwd: root, env: { ...process.env } });
  const cases = readReport(await Bun.file(report).text());
  expect(cases.slice(0, 3).map((c) => c.expects)).toEqual([0, 1, 2]);
  expect(cases.reduce((sum, c) => sum + c.expects, 0)).toBe(3);
});

test('each listed file is there and says why', () => {
  for (const { file, why } of NO_EXPECT) {
    expect(existsSync(join(ROOT, file))).toBe(true);
    expect(why.length).toBeGreaterThan(10);
  }
  expect(Array.isArray(NO_EXPECT)).toBe(true);
});
