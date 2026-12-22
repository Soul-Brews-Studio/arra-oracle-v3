// The private folder and the root above it must be real and closed to other users at every call; rows carry the space's stamp (#3436).
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { PRIVATE_COLLECTION, privateStoreFor } from '@/vector/private-store.ts';
import { asRelic, errorOf, fakeEmbedder, relicOn, seedStore } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder();
const NOT_SAFE = 'the vector folder is not safe to open';
let dir = '', root = '', undo = () => {};
beforeEach(async () => {
  ({ dir, undo } = relicOn(local.url));
  root = path.dirname(dir);
  await seedStore(dir, [{ id: 'n1', text: 'made-up amber' }]);
});
afterEach(async () => { await closeLanceStores(); undo(); });
afterAll(local.stop);
const open = () => asRelic(() => privateStoreFor('relic'));
const refusal = async (work: () => Promise<unknown>) => (await errorOf(work)).message;

test.each(['cedar', ''])('a row stamped "%s" is an error, not a row to skip', async (tenant) => {
  await seedStore(`${dir}-2`, [{ id: 'n1', text: 'made-up amber' }, { id: 'theirs', text: 'their amber', tenant }]);
  fs.renameSync(dir, `${dir}-1`);
  fs.renameSync(`${dir}-2`, dir);
  const store = await open();
  expect(await refusal(() => asRelic(() => store.search('find amber', 5)))).toBe('the vector store holds a row that is not of this space');
});

test.each([0o750, 0o701, 0o755, 0o777])('mode %o on the space or the root is refused, also after opening', async (mode) => {
  const store = await open();
  for (const folder of [dir, root]) {
    fs.chmodSync(folder, mode);
    expect(await refusal(open)).toBe(NOT_SAFE);
    expect(await refusal(() => asRelic(() => store.count()))).toBe(NOT_SAFE);
    fs.chmodSync(folder, 0o700);
  }
  expect(await asRelic(() => store.count())).toBe(1);
});

test('a link in place of the root, the space or the table is refused', async () => {
  for (const folder of [root, dir, path.join(dir, `${PRIVATE_COLLECTION}.lance`)]) {
    fs.renameSync(folder, `${folder}-moved`);
    fs.symlinkSync(`${folder}-moved`, folder);
    expect(await refusal(open)).toBe(NOT_SAFE);
    fs.unlinkSync(folder);
    fs.renameSync(`${folder}-moved`, folder);
  }
  expect(await asRelic(async () => (await open()).count())).toBe(1);
});

test('the switch turned off after opening stops a held store', async () => {
  const store = await open();
  local.asked.length = 0;
  process.env.HTTP_PROXY = 'http://127.0.0.1:1';
  expect(await refusal(() => asRelic(() => store.search('amber', 5)))).toContain('proxy');
  delete process.env.HTTP_PROXY;
  delete process.env.ORACLE_PRIVATE_VECTOR_SPACES;
  expect(await refusal(() => asRelic(() => store.count()))).toContain('not switched on');
  expect(local.asked).toEqual([]);
});
