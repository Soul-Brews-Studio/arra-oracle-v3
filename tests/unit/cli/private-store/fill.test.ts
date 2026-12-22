// `private-store fill` (#3436): a dry run changes nothing; --apply embeds what has no vector, once, into the space's own store only.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, home, names, seedNotes, seedShared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { folderOf, local, stored, todo } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';

const RELIC = names('relic', 40);
seedNotes('relic', RELIC);
seedNotes('cedar', names('cedar', 2));
seedNotes('default', ['plain-1']);
await seedShared([{ id: 'plain-1', space: 'default' }]);
const before = await sharedRows();
afterAll(async () => { await closeLanceStores(); await local.stop(); });
const audit = () => fs.readFileSync(path.join(home, 'arra-exports', 'private-store-audit.jsonl'), 'utf8');
const SECRETS = /secretwording|secretpath|secretid/;

test('a dry run counts and changes nothing', async () => {
  const { code, out } = await cli(['fill', '--space', 'relic']);
  expect(code).toBe(0);
  expect(out).toContain('notes: 40 (with text: 40); vectors: 0; without a vector: 40');
  expect(out).toContain('dry run');
  expect([fs.existsSync(folderOf('relic')), todo(), local.asked, fs.existsSync(path.join(home, 'arra-exports'))]).toEqual([false, [], [], false]);
});

test('--apply needs the space id typed again', async () => {
  for (const more of [[], ['--confirm', 'cedar'], ['--confirm', 'Relic']]) {
    expect((await cli(['fill', '--space', 'relic', '--apply', ...more])).code).toBe(1);
  }
  expect([fs.existsSync(folderOf('relic')), local.asked]).toEqual([false, []]);
});

test('--apply fills the store of this space only', async () => {
  const { code, out } = await cli(apply('fill', 'relic'));
  expect(out).toContain('without a vector: 0');
  expect(code).toBe(0);
  expect((await stored('relic')).map((row) => row.id)).toEqual(RELIC);
  expect(new Set((await stored('relic')).map((row) => row.stamp))).toEqual(new Set(['relic']));
  expect(local.asked.length).toBe(40);
  expect(todo()).toEqual([]);
  expect(fs.existsSync(folderOf('cedar'))).toBe(false);
  expect(await sharedRows()).toEqual(before);
  expect(out).toContain('shared store: 2 rows before, 2 after');
  expect(out).not.toMatch(SECRETS);
  expect(audit()).toContain('"event":"finished"');
  expect(audit()).not.toMatch(/secret|made-up-token/);
});

test('a second run embeds nothing', async () => {
  const asked = local.asked.length;
  expect((await cli(apply('fill', 'relic'))).code).toBe(0);
  expect(local.asked.length).toBe(asked);
});

test('a vector whose note is gone is taken out, and status shows counts only', async () => {
  const { dropNote } = await import('@tests/_support/private-cli-kit.ts');
  dropNote(RELIC[0]!);
  const dry = await cli(['status', '--space', 'relic']);
  expect(dry.out).toContain('notes: 39 (with text: 39); vectors: 40; without a vector: 0; vectors with no note: 1');
  expect(dry.out).not.toMatch(SECRETS);
  expect((await cli(apply('fill', 'relic'))).code).toBe(0);
  expect((await stored('relic')).map((row) => row.id)).toEqual(RELIC.slice(1));
});

test('a space that is not switched on is refused and gets no folder', async () => {
  seedNotes('birch', ['birch-1']);
  const { code, out } = await cli(apply('fill', 'birch'));
  expect([code, fs.existsSync(folderOf('birch'))]).toEqual([1, false]);
  expect(out).toContain('not switched on');
});
