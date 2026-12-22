// #3458: the commands as an operator runs them, in a process of their own with its own data dir.
import '@tests/_support/own-data-dir.ts';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import { note, world } from '@tests/_support/copy-lance-kit.ts';

async function cli(...args: string[]) {
  const run = Bun.spawn([process.execPath, 'run', 'src/cli/index.ts', 'vectors', ...args], { env: { ...process.env, ORACLE_PRIVATE_SPACES: '' }, stdout: 'pipe', stderr: 'pipe' });
  const [out, err] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()]);
  return { code: await run.exited, out: out + err };
}

test('copy-to-lance: a dry run by default, then --apply; wrong arguments exit 1', async () => {
  const w = world();
  w.addNotes('relic', 'hidden');
  await w.add('main', [note('a'), note('hidden')]);
  const args = ['--from', w.from, '--db', w.db, '--to', w.to, '--private', 'relic', '--model', 'main=made-up-model'];
  const dry = await cli('copy-to-lance', ...args);
  expect([dry.code, fs.existsSync(w.to)]).toEqual([0, false]);
  expect(dry.out).toContain('1 to copy; left out: 1 private');
  const real = await cli('copy-to-lance', ...args, '--apply');
  expect([real.code, fs.existsSync(`${w.to}/main.lance`)]).toEqual([0, true]);
  expect(real.out).not.toContain('hidden');
  expect((await cli('copy-to-lance', '--from', w.from)).code).toBe(1);
  expect((await cli('compare-lance', ...args.slice(0, 8))).out).toContain('main: no configured model embeds this collection');
});
