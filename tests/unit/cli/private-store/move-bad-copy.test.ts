// Nothing is removed from the shared store unless the side file is new and reads back as the rows (#3436).
import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, names, seedNotes, seedShared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { local } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 4);
seedNotes('relic', RELIC);
await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
const before = await sharedRows();
const dir = tempDir('private-side-bad-');
afterAll(async () => { await closeLanceStores(); await local.stop(); });

/** Rewrites the file with a trailer that is right for the new body, so only the comparison with the store can tell. */
const forge = (change: (lines: string[]) => string[]) => (file: string) => {
  const lines = change(fs.readFileSync(file, 'utf8').trimEnd().split('\n').slice(0, -1));
  const body = lines.map((line) => `${line}\n`).join('');
  fs.writeFileSync(file, `${body}${JSON.stringify({ end: lines.length - 1, sha256: createHash('sha256').update(body).digest('hex') })}\n`);
};
const edit = (line: string, change: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(line), ...change });

test.each([
  ['cut off', (file: string) => fs.truncateSync(file, fs.statSync(file).size - 20)],
  ['one byte changed', (file: string) => fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('secretwording', 'secretwordinG'))],
  ['a row left out', forge((lines) => lines.slice(0, -1))],
  ['a text changed', forge((lines) => [lines[0]!, edit(lines[1]!, { document: 'other' }), ...lines.slice(2)])],
  ['a vector changed', forge((lines) => [lines[0]!, edit(lines[1]!, { vector: [1] }), ...lines.slice(2)])],
  ['a row twice instead of another', forge((lines) => [lines[0]!, lines[1]!, ...lines.slice(1, -1)])],
])('a side file %s: nothing is removed', async (name, spoil) => {
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', path.join(dir, name)), { hooks: { written: spoil } });
  expect(code).toBe(1);
  expect(out).not.toContain('removed from the shared store');
  expect(await sharedRows()).toEqual(before);
});

test('a file that is there already is not written over, and nothing is removed', async () => {
  const taken = path.join(dir, 'taken');
  fs.writeFileSync(taken, 'kept');
  const { code } = await cli(apply('move-old-rows', 'relic', '--side-file', taken));
  expect([code, fs.readFileSync(taken, 'utf8')]).toEqual([1, 'kept']);
  expect(await sharedRows()).toEqual(before);
});

test('--apply without a side file, or a folder that is not there: nothing is removed', async () => {
  expect((await cli(apply('move-old-rows', 'relic'))).code).toBe(1);
  expect((await cli(apply('move-old-rows', 'relic', '--side-file', path.join(dir, 'no', 'side')))).code).toBe(1);
  expect(await sharedRows()).toEqual(before);
});
