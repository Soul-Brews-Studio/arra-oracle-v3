/** How the full gate judges a run (scripts/gate-core.ts, #3481): each false green a review found is one case here. */
import { expect, test } from 'bun:test';
import { crashed, gateEnv, groupFiles, judge, KNOWN, type Known, type Run, whyFailed } from '../../scripts/gate-core.ts';
import { folderRefusal, isFolderRefusal } from '@tests/_support/maw-refusal.ts';

const G = 'tests/x/', A = 'tests/x/a.test.ts', B = 'tests/x/b.test.ts';
const known: Known[] = [{ group: G, file: A, name: 'outer > old & broken', why: 'made up' }];
const one = (file: string, name: string, state = '', outer = '') => `<testcase name="${name}" classname="${outer}" time="0" file="${file}" line="1" assertions="1"${state ? `><${state} type="x" /></testcase>` : ' />'}`;
/** Without an `output` of its own the run has the summary bun would print for its report. */
const run = (part: Partial<Run>): Run => ({ group: G, files: [A], code: 0, report: one(A, 'fine'), output: ` ${(part.report ?? '').split('<failure ').length - 1} fail\n`, ...part });
const oldFailure = one(A, 'old &amp; broken', 'failure', 'outer');

test('a good run is green, with its counts and the names of skipped tests', () => {
  expect(judge(run({ report: one(A, 'fine') + one(A, 'later', 'skipped', 'inner &gt; outer'), output: ' 0 fail\n' }), [])).toEqual({ pass: 1, skip: 1, known: [], red: [], skipped: ['outer > inner > later'] });
});

test('a known failure is forgiven by its whole name in its own group, and nothing else is', () => {
  expect(judge(run({ code: 1, report: oldFailure }), known)).toMatchObject({ known: ['outer > old & broken'], red: [] });
  expect(judge(run({ code: 1, report: one(A, 'old &amp; broken in a new way', 'failure', 'outer') }), known).red).toHaveLength(2); // the new failure, and the known one is gone
  expect(judge(run({ group: 'tests/y/', code: 1, report: oldFailure }), known).red).toHaveLength(1);
  const elsewhere = oldFailure + one(B, 'old &amp; broken', 'failure', 'outer'); // the same name in another file
  expect(judge(run({ files: [A, B], code: 1, report: elsewhere }), known)).toMatchObject({ known: ['outer > old & broken'], red: ['outer > old & broken'] });
  expect(judge(run({ code: 1, report: oldFailure }), []).red).toHaveLength(1); // an empty list forgives nothing
});

test.each<[string, Partial<Run>, string]>([
  ['a crash after a known failure', { code: 139, report: oldFailure }, 'code 139'],
  ['no report at all', { code: 0, report: null, output: ' 3 pass\n 0 fail' }, 'no report'],
  ['a file that is empty or did not load', { files: [A, B] }, `${B} ran no test`],
  ['an error outside a test, next to a known failure', { code: 1, report: oldFailure, output: 'error: late\n 2 fail\n 1 error\n' }, '1 error(s) outside a test: error: late'],
  ['the same in colour', { code: 1, report: oldFailure, output: ' \x1b[0m\x1b[31m2 fail\x1b[0m\n \x1b[0m\x1b[31m1 error\x1b[0m\n' }, '1 error(s) outside a test'],
  ['a "0 errors" printed before the summary', { code: 1, report: oldFailure, output: ' 0 errors\n 2 fail\n 1 error\n' }, '1 error(s) outside a test'],
  ['more failures counted by bun than the report holds', { code: 1, report: oldFailure, output: ' 1 fail\n 2 fail\n' }, 'bun counted 2 fail, the report holds 1'],
  ['no summary from bun', { output: '' }, 'no summary'],
  ['a file where every test is skipped', { report: one(A, 'a', 'skipped') + one(A, 'b', 'skipped') }, 'every test is skipped'],
  ['a test that returns early and says so', { output: '  [SKIP] no model here\n 0 fail\n' }, 'printed [SKIP]'],
  ['a known failure that is skipped', { report: one(A, 'fine') + one(A, 'old &amp; broken', 'skipped', 'outer') }, 'take it off KNOWN'],
  ['a known failure that is gone', {}, 'take it off KNOWN'],
  ['code 1 without a failed test', { code: 1 }, 'code 1'],
  ['a failure with code 0', { report: one(A, 'bad', 'failure') }, 'code 0'],
  ['a known failure that passes again', { report: one(A, 'old &amp; broken', '', 'outer') }, 'take it off KNOWN'],
])('red: %s', (_name, part, message) => {
  expect(judge(run(part), known).red.join('\n')).toContain(message);
});

test('the vector export test has no excuse: the failure it exists for is red', () => {
  const file = 'tests/http/vector/export-leaves-shared-store.test.ts';
  const back = one(file, 'the cached store still answers after GET /api/vector/export, and after the progress stream', 'failure', 'a vector export leaves the shared store connected');
  expect(judge(run({ group: 'tests/http/vector/', files: [file], code: 1, report: back }), KNOWN).red).toHaveLength(1);
});

test('the maw folder install is skipped on the refusal of the folder only, the whole message', () => {
  const dir = '/r/tools/maw-plugin';
  expect(isFolderRefusal(`${folderRefusal(dir)}\n`, dir)).toBe(true);
  for (const other of ['fatal: cannot create directory: No space left on device', `fatal: detected dubious ownership in repository at '${dir}'`, "fatal: repository '/other' does not exist"]) {
    expect(isFolderRefusal(`maw: git clone failed: ${other}\n`, dir)).toBe(false);
  }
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
  const env = gateEnv({ PATH: '/bin', HOME: '/home/me', DATABASE_URL: 'x', NODE_ENV: 'production', ORACLE_DB_PATH: 'x', ORACLE_DATA_DIR: 'x', ORACLE_API: 'x', ARRA_API_TOKEN: 'x', NEO_ARRA_API: 'x', MCP_TEST: '1', FORCE_COLOR: '1', GHQ_ROOT: 'x', XDG_CONFIG_HOME: 'x', OLLAMA_HOST: 'x', ORACLE_REPO_ROOT: 'x' }, '/box');
  expect(env).toEqual({ PATH: '/bin', HOME: '/box/home', ORACLE_DATA_DIR: '/box/data', ORACLE_REPO_ROOT: '/box/data', TMPDIR: '/box/tmp', NO_COLOR: '1' });
});

test('the error of a red test is shown: its own lines, not those of the test before it', () => {
  const output = 'a.test.ts:\n(pass) first [1.00ms]\n\nerror: database is locked\n(fail) outer > second [2.00ms]\nerror: other\n(fail) third\n';
  expect(whyFailed(output, 'outer > second')).toEqual(['error: database is locked']);
  expect(whyFailed(output, 'third')).toEqual(['error: other']);
  expect(whyFailed(output, 'bun wrote no report (code 1)')).toEqual([]);
});
