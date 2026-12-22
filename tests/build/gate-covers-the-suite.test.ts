/** The full gate (scripts/gate.sh) runs every test file git tracks, except the skips it names with a reason (#3481). */
import { expect, test } from 'bun:test';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../..');
const TEST = /\.(test|spec)\.tsx?$/;
const listed = Bun.spawnSync(['bash', 'scripts/gate.sh', '--list'], { cwd: ROOT }).stdout.toString().trim().split('\n');
const groups = listed.filter((line) => line.startsWith('run ')).map((line) => line.slice(4).trim());
const skips = listed.filter((line) => line.startsWith('skip ')).map((line) => line.slice(5).split(' | '));

function testFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? testFiles(path) : TEST.test(path) ? [path] : [];
  });
}
const runs = (file: string) => groups.some((group) => (group.endsWith('/*')
  ? file.startsWith(group.slice(0, -1)) && !file.slice(group.length - 1).includes('/') : file.startsWith(group)));
const skipped = (file: string) => skips.some(([path]) => (path!.endsWith('/') ? file.startsWith(path!) : file === path));

test('every test file under tests/ is in a group the gate runs, or is a named skip', () => {
  const files = testFiles('tests');
  expect(files.length).toBeGreaterThan(2000);
  expect(files.filter((file) => !runs(file) && !skipped(file))).toEqual([]);
});

test('each skip still exists and says why', () => {
  for (const [path, reason] of skips) {
    expect({ path, exists: existsSync(join(ROOT, path!)) }).toEqual({ path, exists: true });
    expect(reason?.length ?? 0, path).toBeGreaterThan(10);
  }
  expect(skips.length).toBeLessThanOrEqual(4);
});

test('the known failures are few and each says why', async () => {
  const known = (await Bun.file(join(ROOT, 'scripts/gate.sh')).text()).split("KNOWN='")[1]!.split("'\n")[0]!.split('\n');
  expect(known.length).toBeLessThanOrEqual(3); // repair one before adding one
  for (const line of known) expect(line).toMatch(/^.{20,} \| .{10,}$/);
});

test('a folder that is added is run without a change to the script', () => {
  const script = Bun.file(join(ROOT, 'scripts/gate.sh'));
  return script.text().then((text) => { for (const folder of ['tests/vector/', 'tests/db/', 'tests/search/']) { expect(groups).toContain(folder); expect(text.split('\ncd ')[1]).not.toContain(folder); } });
});
