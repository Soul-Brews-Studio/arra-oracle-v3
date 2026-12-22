/** What the full gate (scripts/gate.ts) runs and how it judges a run (#3481). No process is started here, so each rule has a test. */
import { Glob } from 'bun';

/** Test files the gate does not run: a path or glob, and why. */
export const SKIPS: Array<{ path: string; why: string }> = [
  { path: 'tests/integration/docker-compose.test.ts', why: 'needs Docker; the nightly workflow runs it' },
  { path: 'tests/ui-audit/**', why: 'Playwright, needs a browser: bun run test:ui-audit' },
  { path: 'tests/e2e/contrast.spec.ts', why: 'Playwright, needs a browser: bun run test:e2e' },
  { path: 'tests/e2e/*.e2e.ts', why: 'Playwright, needs a browser: bun run test:e2e' },
  { path: 'frontend/e2e/**', why: 'Playwright, needs a browser' },
];

/** Failures delta has too, by group and full test name. `mayPass`: it depends on the machine. Without it, a known failure that
 *  passes again is red until it is taken off this list, so that a real break of the test is never forgiven. */
export interface Known { group: string; name: string; why: string; mayPass?: boolean }
export const KNOWN: Known[] = [
  { group: 'tests/http/hub/', name: 'core mounts nothing of the door under /api/federation', why: 'hub door mount, open' },
  { group: 'tests/http/vector/', name: 'a vector export leaves the shared store connected > the cached store still answers after GET /api/vector/export, and after the progress stream', why: 'needs a local Ollama on port 11434', mayPass: true },
  { group: 'tests/indexer/', name: 'it applies to an existing database: the rows and every other table stay as they were', why: 'the test is wrong, repaired in #3479' },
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

export interface Case { file: string; name: string; state: 'pass' | 'fail' | 'skip' }
const plain = (text: string) => text.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** The tests in bun's JUnit report, with the names bun prints: `outer > inner > test`. */
export function readReport(xml: string): Case[] {
  return [...xml.matchAll(/<testcase name="([^"]*)" classname="([^"]*)"[^>]*? file="([^"]*)"[^>]*?(\/>|>([\s\S]*?)<\/testcase>)/g)].map(([, name, outer, file, , body = '']) => ({
    file: plain(file!), name: [...plain(outer!).split(' > ').filter(Boolean).reverse(), plain(name!)].join(' > '),
    state: /<(failure|error)\b/.test(body) ? 'fail' : /<skipped\b/.test(body) ? 'skip' : 'pass',
  }));
}

/** One `bun test` run. `report` is null when bun wrote none; `output` is what it printed. */
export interface Run { group: string; files: string[]; code: number; report: string | null; output: string }
export interface Verdict { pass: number; skip: number; known: string[]; red: string[]; skipped: string[] }

/** bun itself crashed (SIGTRAP, SIGSEGV): the group is run once more. */
export const crashed = (run: Run) => run.code === 133 || run.code === 139;

export function judge(run: Run, knownList: Known[] = KNOWN): Verdict {
  const { group, files, code, output } = run, cases = run.report === null ? [] : readReport(run.report);
  const red: string[] = [], known: string[] = [];
  const isKnown = (name: string) => knownList.some((k) => k.group === group && k.name === name);
  const failed = cases.filter((c) => c.state === 'fail').map((c) => c.name);
  // Without a report the failures printed before the crash still count.
  if (run.report === null) failed.push(...[...output.matchAll(/^\(fail\) (.*?)(?: \[[\d.]+m?s\])?$/gm)].map(([, name]) => name!));
  for (const name of failed) (isKnown(name) ? known : red).push(name);
  if (run.report === null) red.push(`bun wrote no report (code ${code})`);
  else for (const file of files.filter((f) => !cases.some((c) => c.file === f))) red.push(`${file} ran no test: empty, or it did not load`);
  const errors = Number(/^ *(\d+) errors?$/m.exec(output)?.[1] ?? 0);
  if (errors > 0) red.push(`${errors} error(s) outside a test: ${/^error: .*/m.exec(output)?.[0] ?? ''}`);
  if (code > 1 || (code === 1 && !failed.length && !errors) || (code === 0 && failed.length)) red.push(`bun ended with code ${code} and ${failed.length} failed tests`);
  for (const k of knownList) if (k.group === group && !k.mayPass && cases.some((c) => c.name === k.name && c.state === 'pass')) red.push(`passes again, take it off KNOWN: ${k.name}`);
  return { pass: cases.filter((c) => c.state === 'pass').length, skip: cases.filter((c) => c.state === 'skip').length, known, red, skipped: cases.filter((c) => c.state === 'skip').map((c) => c.name) };
}

/** The environment of a group: nothing from the shell that names a database, a server or a space, and a home of its own. */
export function gateEnv(shell: Record<string, string | undefined>, box: string): Record<string, string> {
  const kept = Object.entries(shell).filter(([key, value]) => value !== undefined && !/^(ORACLE|ARRA|NEO_ARRA)_|^(DATABASE_URL|NODE_ENV|MCP_TEST)$/.test(key));
  return { ...Object.fromEntries(kept) as Record<string, string>, HOME: `${box}/home`, ORACLE_DATA_DIR: `${box}/data`, TMPDIR: `${box}/tmp` };
}
