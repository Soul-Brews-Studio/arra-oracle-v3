// A half-done state is told as it is: status with a store that cannot be opened, a restore's leftover, a stray file (#3436).
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, names, seedNotes } from '@tests/_support/private-cli-kit.ts';
import { folderOf, local, root } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

seedNotes('relic', names('relic', 3));
const backup = path.join(tempDir('private-half-'), 'backup');
expect((await cli(apply('fill', 'relic'))).code).toBe(0);
afterAll(async () => { await closeLanceStores(); await local.stop(); });

test('a backup leaves out what a restore would refuse', async () => {
  fs.writeFileSync(path.join(folderOf('relic'), 'stray'), 'made up');
  expect((await cli(apply('backup', 'relic', '--to', backup))).code).toBe(0);
  expect(fs.existsSync(path.join(backup, 'stray'))).toBe(false);
});

test('a restore dry run tells of a restore that was stopped', async () => {
  await closeLanceStores();
  fs.renameSync(folderOf('relic'), path.join(path.dirname(backup), 'aside'));
  fs.mkdirSync(path.join(root, 'private-restore', 'relic.partial'), { recursive: true });
  const { code, out } = await cli(['restore', '--space', 'relic', '--from', backup]);
  expect([code, out.includes('was stopped before')]).toEqual([1, true]);
  fs.rmdirSync(path.join(root, 'private-restore', 'relic.partial'));
  expect((await cli(['restore', '--space', 'relic', '--from', backup])).code).toBe(0);
});

test('status still reports the list and the shared store when the store cannot be opened', async () => {
  fs.mkdirSync(folderOf('relic'), { mode: 0o700 });
  fs.mkdirSync(path.join(folderOf('relic'), 'private_docs.lance'));
  const { code, out } = await cli(['status', '--space', 'relic']);
  expect(out).toContain('store: the vector store does not say which model it was made with; on the list: 0');
  expect(out).toContain('rows of this space in the shared store: 0');
  expect(code).toBe(1);
});
