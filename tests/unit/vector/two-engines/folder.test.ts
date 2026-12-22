// #3458, gate A12 (lancedb; sqlite-vec is one file and has no folder of tables): a shared folder another user could plant a
// link in, or one that leads into the private vector root, is not opened.
import '@tests/_support/own-data-dir.ts';
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { setEnv } from '@tests/_support/env-undo.ts';
import { doc, freshDir, openStore } from '@tests/_support/two-engines-kit.ts';

const NOT_SAFE = 'the vector folder is not safe to open';
let undo = () => {};
afterEach(() => undo());

async function filled(): Promise<string> {
  const dir = freshDir('lancedb'), store = openStore('lancedb', dir);
  await store.addDocuments([doc('a')]);
  await store.close();
  return dir;
}

test('a world-writable folder is refused; a group-writable one only when a private space is set', async () => {
  const dir = await filled();
  undo = setEnv({ ORACLE_PRIVATE_SPACES: undefined });
  fs.chmodSync(dir, 0o775);
  expect((await openStore('lancedb', dir).getStatsStrict()).count).toBe(1);
  fs.chmodSync(dir, 0o777);
  await expect(openStore('lancedb', dir).getStatsStrict()).rejects.toThrow(NOT_SAFE);
  await expect(openStore('lancedb', dir).addDocuments([doc('b')])).rejects.toThrow(NOT_SAFE);
  undo();
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic' });
  fs.chmodSync(dir, 0o775);
  await expect(openStore('lancedb', dir).query('any')).rejects.toThrow(NOT_SAFE);
  await expect(openStore('lancedb', dir).deleteDocuments(['a'])).rejects.toThrow(NOT_SAFE);
});

test('a table that is a link into a private vector root is refused', async () => {
  const dir = await filled(), elsewhere = path.join(freshDir('lancedb'), 'private-vectors', 'relic');
  fs.mkdirSync(elsewhere, { recursive: true });
  fs.renameSync(path.join(dir, 'two.lance'), path.join(elsewhere, 'two.lance'));
  fs.symlinkSync(path.join(elsewhere, 'two.lance'), path.join(dir, 'two.lance'));
  await expect(openStore('lancedb', dir).query('any')).rejects.toThrow(NOT_SAFE);
  await expect(openStore('lancedb', elsewhere).getStatsStrict()).rejects.toThrow(NOT_SAFE);
});
