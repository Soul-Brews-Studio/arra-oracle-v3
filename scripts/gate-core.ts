/** What the full gate (scripts/gate.ts) runs and how it judges a run (#3481). No process is started here, so each rule has a test. */
import { Glob } from 'bun';

/** Test files the gate does not run: a path or glob, and why. */
export const SKIPS: Array<{ path: string; why: string }> = [
  { path: 'tests/integration/docker-compose.test.ts', why: 'needs Docker; the nightly workflow runs it' },
  { path: 'tests/ui-audit/*.spec.ts', why: 'Playwright, needs a browser: bun run test:ui-audit' },
  { path: 'tests/e2e/contrast.spec.ts', why: 'Playwright, needs a browser: bun run test:e2e' },
  { path: 'tests/e2e/*.e2e.ts', why: 'Playwright, needs a browser: bun run test:e2e' },
  { path: 'frontend/e2e/*.spec.ts', why: 'Playwright; runs nowhere today: no script or workflow starts frontend/playwright.config.ts' },
  { path: 'tests/unit/integration/mcp.test.ts', why: 'every test waits for MCP_TEST=1: bun run test:integration:mcp' },
  { path: 'tests/http/core.test.ts', why: 'every test waits for ORACLE_LIVE_CONTRACT=1 and a running server' },
  { path: 'tests/cli/serve-command.test.ts', why: 'describe.skip: it tests a design that is gone, nothing to run' },
];

/** Files where every test may be skipped on a machine without the tool they need. With the tool, or anywhere else, that is red:
 *  nothing was tested. */
export const MAY_SKIP_ALL: Array<{ file: string; needs: string; why: string }> = [
  { file: 'tests/integration/maw-arra-plugin-local-install.test.ts', needs: 'maw', why: 'no maw on PATH' },
];

/** Files whose tests may pass without a single expect(), by name, with the reason. Every other such file is red: it checks
 *  nothing. A listed file that calls expect() is red until it is taken off. */
export const NO_EXPECT: Array<{ file: string; why: string }> = [];

/** Failures delta has too, by group, file and full test name. One that does not fail any more is red until it is taken off
 *  this list, so that a later break of the test is never forgiven. An entry forgives `count` failures (one when not said):
 *  a further test of the same name is red. */
export interface Known { group: string; file: string; name: string; why: string; count?: number }
export const KNOWN: Known[] = [
  { group: 'tests/http/hub/', file: 'tests/http/hub/door-absent.test.ts', name: 'core mounts nothing of the door under /api/federation', why: 'hub door mount, open' },
];

const TEST_FILE = /[._](test|spec|e2e)\.[cm]?[jt]sx?$/;
export const isTestFile = (file: string): boolean => TEST_FILE.test(file);
export const skipOf = (file: string) => SKIPS.find(({ path }) => path === file || new Glob(path).match(file));

/** tests/<folder>/, but each folder of tests/http/ alone (all of it in one run crashes bun, #2867); elsewhere <top>/<folder>/.
 *  Files that lie loose in one of those get the group `<folder>/*`. */
export function groupOf(file: string): string {
  const parts = file.split('/'), depth = file.startsWith('tests/http/') ? 3 : 2;
  return parts.length > depth ? `${parts.slice(0, depth).join('/')}/` : `${parts.slice(0, -1).join('/') || '.'}/*`;
}
export function groupFiles(files: string[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const file of files.filter((f) => isTestFile(f) && !skipOf(f)).sort()) groups.set(groupOf(file), [...groups.get(groupOf(file)) ?? [], file]);
  return new Map([...groups].sort(([a], [b]) => (a < b ? -1 : 1)));
}

export interface Case { file: string; name: string; state: 'pass' | 'fail' | 'skip'; expects: number }
const plain = (text: string) => text.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** The tests in bun's JUnit report, with the names bun prints: `outer > inner > test`. */
export function readReport(xml: string): Case[] {
  return [...xml.matchAll(/<testcase name="([^"]*)" classname="([^"]*)"[^>]*? file="([^"]*)"([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)].map(([, name, outer, file, rest, , body = '']) => ({
    expects: Number(/ assertions="(\d+)"/.exec(rest!)?.[1] ?? 0),
    file: plain(file!), name: [...plain(outer!).split(' > ').filter(Boolean).reverse(), plain(name!)].join(' > '),
    state: /<(failure|error)\b/.test(body) ? 'fail' : /<skipped\b/.test(body) ? 'skip' : 'pass',
  }));
}

/** One `bun test` run. `report` is null when bun wrote none; `output` is what it printed. */
export interface Run { group: string; files: string[]; code: number; report: string | null; output: string }
/** What bun printed for a failed test: the lines before its `(fail)` line, back to the one of the test before it. For the reader only. */
export function whyFailed(output: string, name: string, most = 25): string[] {
  const lines = output.split('\n'), at = lines.findIndex((line) => line.startsWith(`(fail) ${name}`));
  const from = lines.slice(0, Math.max(at, 0)).findLastIndex((line) => /^\((pass|fail|skip|todo)\)|^\S+\.test\.tsx?:$/.test(line));
  return at < 0 ? [] : lines.slice(from + 1, at).filter((line) => line.trim()).slice(-most).map((line) => line.slice(0, 400));
}

export interface Verdict { pass: number; skip: number; known: string[]; red: string[]; skipped: string[] }

/** bun itself crashed (SIGTRAP, SIGSEGV): the group is run once more. */
export const crashed = (run: Run) => run.code === 133 || run.code === 139;

const COLOUR = /\x1b\[[0-9;?]*[A-Za-z]/g;
/** A count of bun's summary, e.g. ` 2 fail`. The last one: a test may print the same words earlier. */
const summary = (output: string, word: string) => [...output.matchAll(new RegExp(`^ *(\\d+) ${word}$`, 'gm'))].at(-1)?.[1];

/** What `judge` takes besides the run: the list of files that may check nothing, and whether the machine has a tool. */
export interface Rules { noExpect?: typeof NO_EXPECT; has?: (tool: string) => boolean }

export function judge(run: Run, knownList: Known[] = KNOWN, { noExpect = NO_EXPECT, has = (tool) => Bun.which(tool) !== null }: Rules = {}): Verdict {
  const { group, files, code } = run, output = run.output.replace(COLOUR, ''), cases = run.report === null ? [] : readReport(run.report);
  const red: string[] = [], known: string[] = [], mine = knownList.filter((k) => k.group === group);
  const failed: Array<{ file?: string; name: string }> = cases.filter((c) => c.state === 'fail');
  // Without a report the failures printed before the crash still count.
  if (run.report === null) failed.push(...[...output.matchAll(/^\(fail\) (.*?)(?: \[[\d.]+m?s\])?$/gm)].map(([, name]) => ({ name: name! })));
  const forgives = new Map(mine.map((k) => [k, k.count ?? 1]));
  for (const { file, name } of failed) {
    const entry = mine.find((k) => k.name === name && (!file || k.file === file) && forgives.get(k)! > 0);
    if (entry) forgives.set(entry, forgives.get(entry)! - 1);
    (entry ? known : red).push(name);
  }
  const errors = Number(summary(output, 'errors?') ?? 0), fails = summary(output, 'fail');
  if (errors > 0) red.push(`${errors} error(s) outside a test: ${/^error: .*/m.exec(output)?.[0] ?? ''}`);
  if (/^\s*\[SKIP\]/m.test(output)) red.push('a test printed [SKIP] and counted as passed: use test.skipIf');
  if (run.report === null) red.push(`bun wrote no report (code ${code})`);
  else {
    for (const file of files) {
      const own = cases.filter((c) => c.file === file);
      if (!own.length) red.push(`${file} ran no test: empty, or it did not load`);
      else if (own.every((c) => c.state === 'skip') && !MAY_SKIP_ALL.some((m) => m.file === file && !has(m.needs))) red.push(`${file}: every test is skipped, nothing was tested`);
      const passed = own.filter((c) => c.state === 'pass'), expects = passed.reduce((sum, c) => sum + c.expects, 0);
      const listed = noExpect.some((n) => n.file === file);
      if (passed.length && !expects && !listed) red.push(`${file}: passes with 0 expect() calls, it checks nothing`);
      if (expects && listed) red.push(`${file}: calls expect() now, take it off NO_EXPECT`);
    }
    // bun's own count holds each failed test and each error outside a test
    if (fails === undefined) red.push('bun printed no summary');
    else if (Number(fails) !== failed.length + errors) red.push(`bun counted ${fails} fail, the report holds ${failed.length} and ${errors} error(s)`);
    for (const k of mine) {
      const times = cases.filter((c) => c.state === 'fail' && c.file === k.file && c.name === k.name).length;
      if (!times) red.push(`does not fail any more (passes, skipped or gone), take it off KNOWN: ${k.name}`);
      else if (times < (k.count ?? 1)) red.push(`fails ${times} time(s), not ${k.count}: lower its count in KNOWN: ${k.name}`);
    }
  }
  if (code > 1 || (code === 1 && !failed.length && !errors) || (code === 0 && failed.length)) red.push(`bun ended with code ${code} and ${failed.length} failed tests`);
  const count = (state: Case['state']) => cases.filter((c) => c.state === state).length;
  return { pass: count('pass'), skip: count('skip'), known, red, skipped: cases.filter((c) => c.state === 'skip').map((c) => c.name) };
}

/** The environment of a group: nothing from the shell that names a database, a server, a notes folder or a space, a home of its
 *  own, and no colour (the output is read back). */
export function gateEnv(shell: Record<string, string | undefined>, box: string): Record<string, string> {
  const SHELL_ONLY = /^(ORACLE|ARRA|NEO_ARRA|OLLAMA|XDG)_|^(DATABASE_URL|NODE_ENV|MCP_TEST|FORCE_COLOR|GHQ_ROOT|MAW_PLUGINS_DIR|VECTOR_URL|QDRANT_URL|GITHUB_TOKEN|USERPROFILE)$/;
  const kept = Object.entries(shell).filter(([key, value]) => value !== undefined && !SHELL_ONLY.test(key));
  return { ...Object.fromEntries(kept) as Record<string, string>, HOME: `${box}/home`, ORACLE_DATA_DIR: `${box}/data`, ORACLE_REPO_ROOT: `${box}/data`, TMPDIR: `${box}/tmp`, NO_COLOR: '1' };
}
