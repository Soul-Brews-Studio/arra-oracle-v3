// `private-store backup` (#3436): a checked copy under the store's lock, closed to others, never over anything.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, names, seedNotes } from '@tests/_support/private-cli-kit.ts';
import { folderOf, local, root, stored } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

seedNotes('relic', names('relic', 5));
const dir = tempDir('private-backup-');
expect((await cli(apply('fill', 'relic'))).code).toBe(0);
afterAll(async () => { await closeLanceStores(); await local.stop(); });
const to = (name: string) => path.join(dir, name);

test('a dry run writes nothing', async () => {
  const { code, out } = await cli(['backup', '--space', 'relic', '--to', to('good')]);
  expect([code, out.includes('vectors in the store: 5'), fs.readdirSync(dir)]).toEqual([0, true, []]);
});

test('--apply writes a closed copy with the hash of every file', async () => {
  const { code, out } = await cli(apply('backup', 'relic', '--to', to('good')));
  expect(out).toContain('backup written and checked: 5 vectors');
  expect(code).toBe(0);
  expect(fs.readdirSync(dir)).toEqual(['good']);
  const record = JSON.parse(fs.readFileSync(path.join(to('good'), 'backup.json'), 'utf8'));
  expect([record.space, record.rows]).toEqual(['relic', 5]);
  for (const entry of fs.readdirSync(to('good'), { recursive: true, withFileTypes: true })) {
    expect(fs.statSync(path.join(entry.parentPath, entry.name)).mode & 0o077).toBe(0);
  }
  expect(out).not.toMatch(/secretwording|secretid|private-backup-/);
});

test('a copy that does not verify stays .partial and is no backup', async () => {
  const spoil = (partial: string) => {
    const file = fs.readdirSync(partial, { recursive: true, encoding: 'utf8' }).find((name) => name.endsWith('.lance') && name.includes('data'))!;
    fs.appendFileSync(path.join(partial, file), 'x');
  };
  const { code } = await cli(apply('backup', 'relic', '--to', to('bad')), { hooks: { copied: spoil } });
  expect(code).toBe(1);
  expect([fs.existsSync(to('bad')), fs.existsSync(`${to('bad')}.partial`)]).toEqual([false, true]);
  expect((await stored('relic')).length).toBe(5);
  expect((await cli(apply('backup', 'relic', '--to', to('bad')))).out).toContain('there already');
});

test('not over a folder that is there, not into an open folder, not inside the data dir', async () => {
  fs.mkdirSync(to('full'));
  fs.writeFileSync(path.join(to('full'), 'kept'), 'kept');
  fs.mkdirSync(to('empty'));
  fs.mkdirSync(to('open'));
  fs.chmodSync(to('open'), 0o755);
  for (const target of [to('full'), to('empty'), path.join(to('open'), 'copy'), path.join(root, 'copy'), path.join(folderOf('relic'), 'copy')]) {
    expect((await cli(apply('backup', 'relic', '--to', target))).code).toBe(1);
  }
  expect([fs.readdirSync(to('full')), fs.readdirSync(to('empty')), fs.readdirSync(to('open')), fs.existsSync(path.join(root, 'copy'))]).toEqual([['kept'], [], [], false]);
});
