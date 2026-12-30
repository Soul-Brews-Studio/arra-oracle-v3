// Run by tests/build/temp-dirs-removed.test.ts in a child `bun test`: it makes temp dirs at three moments, prints them,
// and (with TEMP_DIR_FIXTURE_FAIL=1) fails a test. The parent then checks that none of the dirs is left.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeAtEnd, tempDir } from '@tests/_support/temp-dir.ts';

const atLoad = tempDir('temp-dir-fixture-load-');
let inHook = '';
const say = (dir: string) => console.log(`TEMP_DIR ${dir}`);

beforeAll(() => { inHook = tempDir('temp-dir-fixture-hook-'); });
// The file's own afterAll still sees its dirs: the removal runs after it.
afterAll(() => { console.log(`STILL_THERE ${existsSync(atLoad) && existsSync(inHook)}`); });

test('makes dirs and files', () => {
  const inTest = tempDir('temp-dir-fixture-test-');
  const nested = tempDir('nested-', inTest);
  writeFileSync(join(nested, 'note.md'), '# x');
  const plain = removeAtEnd(join(atLoad, '..', `temp-dir-fixture-plain-${process.pid}.txt`));
  writeFileSync(plain, 'x');
  for (const dir of [atLoad, inHook, inTest, plain]) say(dir);
  expect(existsSync(join(nested, 'note.md'))).toBe(true);
});

test('fails when asked to', () => {
  expect(process.env.TEMP_DIR_FIXTURE_FAIL).not.toBe('1');
});
