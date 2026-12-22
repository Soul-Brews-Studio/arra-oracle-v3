/**
 * The whole test suite, group by group, one at a time (#3481).
 *
 *   bun scripts/gate.ts                    type checks and everything; needs a clean checkout, ends with GATE_OK or GATE_RED
 *   bun scripts/gate.ts tests/db/ ...      only these groups; ends with PART_OK or PART_RED, which is never a full gate
 *   bun scripts/gate.ts --list             the groups and the named skips, nothing is run
 *
 * The groups come from the files git sees, never from a list kept by hand: a folder is run the day it is added.
 * The rules, the skips and the known failures are in scripts/gate-core.ts.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crashed, gateEnv, groupFiles, judge, KNOWN, SKIPS, type Run, whyFailed } from './gate-core.ts';
import { ownPackages, saysWhich } from './gate-packages.ts';
import { typeChecks } from './gate-types.ts';

const at = process.argv.indexOf('--root'), ROOT = resolve(at > 0 ? process.argv[at + 1]! : join(import.meta.dir, '..'));
const args = process.argv.slice(2).filter((_, i) => at < 0 || (i !== at - 2 && i !== at - 1));
const MINUTES = 10; // for one group
const git = (...command: string[]) => {
  const run = Bun.spawnSync(['git', ...command], { cwd: ROOT, env: process.env });
  if (run.exitCode !== 0) throw new Error(`git ${command[0]} failed: ${run.stderr}`);
  return run.stdout.toString();
};
const listed = git('ls-files', '-z', '-c', '-o', '--exclude-standard').split('\0').filter(Boolean);
const groups = groupFiles(listed.filter((file) => existsSync(join(ROOT, file))));

if (args.includes('--list')) {
  for (const [group, files] of groups) console.log(`run  ${group} (${files.length})`);
  for (const { path, why } of SKIPS) console.log(`skip ${path} | ${why}`);
  process.exit(0);
}

// all of the repo and nothing less: started on a folder of it, git lists only that folder
const full = args.length === 0 && realpathSync(ROOT) === realpathSync(git('rev-parse', '--show-toplevel').trim());
const wanted = args.length ? args : [...groups.keys()], started = Date.now();
const box = mkdtempSync(join(tmpdir(), 'arra-gate-'));
process.on('exit', () => rmSync(box, { recursive: true, force: true }));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(130));

let pass = 0, fail = 0, known = 0, ran = 0, skipped = 0;
const crashes: string[] = [], left: string[] = [];
const red = (group: string, what: string) => { fail++; console.log(`  RED   ${group} ${what.slice(0, 260)}`); };
const commit = git('rev-parse', 'HEAD').trim();
const dirty = (when: string) => {
  if (!full) return;
  if (git('status', '--porcelain').trim()) red('checkout', `not clean ${when}: the result would name a commit it did not test`);
  if (git('rev-parse', 'HEAD').trim() !== commit) red('checkout', `another commit ${when} than at the start: the run mixed two versions`);
};

console.log(`gate ${git('log', '-1', '--format=%h %s').trim().slice(0, 70)}`);
dirty('at the start');
// bun gives the values of a .env file to every test and every process it starts: nothing is run beside one
const envFiles = ['.env', '.env.local', '.env.test', '.env.test.local'].filter((name) => existsSync(join(ROOT, name)));
for (const name of envFiles) red('checkout', `${name} is here: bun would give its values, a database path too, to every test`);
if (envFiles.length) { console.log(`${full ? 'GATE' : 'PART'}_RED ${fail}`); process.exit(1); }
// a part without the Studio does not use them
const packages = full || wanted.some((group) => group.startsWith('frontend/')) ? ownPackages(ROOT) : [];
for (const own of packages) if (!own.ok) red(own.user, `is tested with another copy, not with ${own.own} of this checkout: ${saysWhich(own, ROOT)}`);
if (full) {
  for (const file of groupFiles(listed.filter((name) => !existsSync(join(ROOT, name)))).values()) red('checkout', `tracked, but not on disk: ${file.join(' ')}`);
  const checks = typeChecks(ROOT, listed); left.push(...checks.left);
  if (checks.missing) red('tsc frontend', checks.missing);
  for (const { name, cwd, args: options } of checks.run) {
    const tsc = Bun.spawnSync([process.execPath, 'x', 'tsc', ...options], { cwd: join(ROOT, cwd), env: process.env, stdout: 'inherit', stderr: 'inherit' });
    console.log(`${name}=${tsc.exitCode}`);
    if (tsc.exitCode !== 0) red(name, `code ${tsc.exitCode}`);
  }
}

async function runOnce(group: string, files: string[], attempt: number): Promise<Run> {
  const own = join(box, `${ran}-${attempt}`), report = join(own, 'report.xml');
  for (const dir of ['home', 'data', 'tmp']) mkdirSync(join(own, dir), { recursive: true });
  const child = Bun.spawn([process.execPath, 'test', '--isolate', '--reporter=junit', `--reporter-outfile=${report}`, ...files.map((file) => `./${file}`)], {
    cwd: ROOT, env: gateEnv(process.env, own), stdin: 'ignore', stdout: Bun.file(join(own, 'out.log')), stderr: Bun.file(join(own, 'err.log')),
  });
  let late = false;
  const timer = setTimeout(() => { late = true; child.kill('SIGKILL'); }, MINUTES * 60_000);
  const status = await child.exited; clearTimeout(timer);
  const code = child.signalCode && status < 128 ? 128 : status; // ended by a signal is never a normal end
  const text = (name: string) => (existsSync(join(own, name)) ? readFileSync(join(own, name), 'utf8') : '');
  const run = { group, files, code, report: existsSync(report) ? text('report.xml') : null, output: `${text('out.log')}\n${text('err.log')}` };
  if (late) red(group, `stopped after ${MINUTES} minutes`);
  rmSync(own, { recursive: true, force: true });
  return run;
}

for (const group of wanted) {
  const t0 = Date.now(), files = groups.get(group); ran++;
  if (!files) { red(group, 'is not a group: see --list'); continue; }
  let run = await runOnce(group, files, 1);
  if (crashed(run)) {
    console.log(`  CRASH ${group} bun ended with code ${run.code}; the group runs once more`);
    crashes.push(group);
    for (const name of judge({ ...run, code: 1, report: null }).red.filter((what) => !/^bun (wrote|ended)/.test(what))) red(group, `before the crash: ${name}`);
    run = await runOnce(group, files, 2);
  }
  const result = judge(run);
  for (const name of result.known) console.log(`  KNOWN ${group} ${name}`);
  for (const name of result.skipped) console.log(`  SKIP  ${group} ${name}`);
  for (const what of result.red) { red(group, what); for (const line of whyFailed(run.output, what)) console.log(`        | ${line}`); }
  pass += result.pass; skipped += result.skip; known += result.known.length;
  console.log(`${group.padEnd(30)} ${String(files.length).padStart(3)} files ${String(result.pass).padStart(5)} pass ${String(result.skip).padStart(3)} skip ${String(result.red.length + result.known.length).padStart(3)} fail ${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s`);
}
dirty('at the end');
if (full && !pass) red('gate', 'no test passed: nothing was tested');
for (const own of packages) console.log(`tested with ${saysWhich(own, ROOT)}${own.ok ? '' : ', NOT the one of this checkout'}`);
const also = [crashes.length ? `, ${crashes.length} crash(es) run again: ${crashes.join(' ')}` : '', left.length ? `, NOT type checked: ${left.join(', ')}` : ''].join('');
console.log(`${pass} pass, ${fail + known} fail (${known} known of ${KNOWN.length}), ${skipped} skipped, ${ran} groups of ${groups.size}, ${Math.round((Date.now() - started) / 1000)} s${also}, files not run: ${SKIPS.map(({ path }) => path).join(' ')}`);
console.log(`${full ? 'GATE' : 'PART'}_${fail ? `RED ${fail}` : 'OK'} (${skipped} skipped${also})`);
process.exit(fail ? 1 : 0);
