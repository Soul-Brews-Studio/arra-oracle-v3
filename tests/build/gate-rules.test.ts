/** How the full gate judges a run (scripts/gate-core.ts, #3481): each false green a review found is one case here. */
import { expect, test } from 'bun:test';
import { crashed, gateEnv, groupFiles, judge, type Known, type Run } from '../../scripts/gate-core.ts';

const G = 'tests/x/', A = 'tests/x/a.test.ts', B = 'tests/x/b.test.ts';
const known: Known[] = [{ group: G, name: 'outer > old & broken', why: 'made up' }];
const one = (file: string, name: string, state = '', outer = '') => `<testcase name="${name}" classname="${outer}" time="0" file="${file}" line="1" assertions="1"${state ? `><${state} /></testcase>` : ' />'}`;
const run = (part: Partial<Run>): Run => ({ group: G, files: [A], code: 0, report: one(A, 'fine'), output: '', ...part });
const oldFailure = one(A, 'old &amp; broken', 'failure', 'outer');

test('a good run is green, with its counts and the names of skipped tests', () => {
  expect(judge(run({ report: one(A, 'fine') + one(A, 'later', 'skipped', 'inner &gt; outer') }), [])).toEqual({ pass: 1, skip: 1, known: [], red: [], skipped: ['outer > inner > later'] });
});

test('a known failure is forgiven by its whole name in its own group, and nothing else is', () => {
  expect(judge(run({ code: 1, report: oldFailure }), known)).toMatchObject({ known: ['outer > old & broken'], red: [] });
  expect(judge(run({ code: 1, report: one(A, 'old &amp; broken in a new way', 'failure', 'outer') }), known).red).toHaveLength(1);
  expect(judge(run({ group: 'tests/y/', code: 1, report: oldFailure }), known).red).toHaveLength(1);
  expect(judge(run({ code: 1, report: oldFailure }), []).red).toHaveLength(1); // an empty list forgives nothing
});

test.each<[string, Partial<Run>, string]>([
  ['a crash after a known failure', { code: 139, report: oldFailure }, 'code 139'],
  ['no report at all', { code: 0, report: null, output: ' 3 pass\n 0 fail' }, 'no report'],
  ['a file that is empty or did not load', { files: [A, B] }, `${B} ran no test`],
  ['an error outside a test, next to a known failure', { code: 1, report: oldFailure, output: 'error: late\n 1 error\n' }, '1 error(s) outside a test: error: late'],
  ['code 1 without a failed test', { code: 1 }, 'code 1'],
  ['a failure with code 0', { report: one(A, 'bad', 'failure') }, 'code 0'],
  ['a known failure that passes again', { report: one(A, 'old &amp; broken', '', 'outer') }, 'take it off KNOWN'],
])('red: %s', (_name, part, message) => {
  expect(judge(run(part), known).red.join('\n')).toContain(message);
});

test('failures printed before a crash count', () => {
  const run1 = run({ code: 133, report: null, output: '(pass) fine\n(fail) outer > new one [1.20ms]\n' });
  expect(crashed(run1)).toBe(true);
  expect(judge(run1, known).red).toContain('outer > new one');
});

test('no group is lost: loose files, other names of a test file, a space, a Thai name', () => {
  const files = ['tests/new/a.test.ts', 'tests/new/deep/ไทย ก.test.ts', 'tests/http/a.test.ts', 'tests/http/hub/b.spec.tsx', 'tests/x_test.ts', 'cli/src/c.test.mts', 'tests/new/kit.ts', 'tests/ui-audit/audit.spec.ts'];
  expect([...groupFiles(files)]).toEqual([
    ['cli/src/', ['cli/src/c.test.mts']], ['tests/*', ['tests/x_test.ts']], ['tests/http/*', ['tests/http/a.test.ts']],
    ['tests/http/hub/', ['tests/http/hub/b.spec.tsx']], ['tests/new/', ['tests/new/a.test.ts', 'tests/new/deep/ไทย ก.test.ts']],
  ]);
});

test('a group sees no database, server or space of the shell', () => {
  const env = gateEnv({ PATH: '/bin', HOME: '/home/me', DATABASE_URL: 'x', NODE_ENV: 'production', ORACLE_DB_PATH: 'x', ORACLE_DATA_DIR: 'x', ORACLE_API: 'x', ARRA_API_TOKEN: 'x', NEO_ARRA_API: 'x', MCP_TEST: '1' }, '/box');
  expect(env).toEqual({ PATH: '/bin', HOME: '/box/home', ORACLE_DATA_DIR: '/box/data', TMPDIR: '/box/tmp' });
});
