// The folder and its table must be there at every call, and a read never makes one (#3436). Both ways into the opener.
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { DOORS, errorOf, fakeEmbedder, relicOn, seedStore } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder();
const NO_STORE = 'there is no vector store yet', ROWS = [{ id: 'n1', text: 'made-up amber' }];
let undo = () => {};
beforeEach(() => { ({ undo } = relicOn(local.url)); });
afterEach(async () => { await closeLanceStores(); undo(); });
afterAll(local.stop);

describe.each(DOORS)('$name', ({ collection, dir: at, open, within }) => {
  const count = () => within(async () => (await open()).count());
  const refusal = async (work: () => Promise<unknown> = count) => (await errorOf(work)).message;
  const seed = (rows = ROWS) => seedStore(at(), rows, collection);

  test('missing: refused, and nothing is made', async () => {
    expect(await refusal()).toBe(NO_STORE);
    expect(fs.existsSync(path.dirname(at())) && fs.readdirSync(path.dirname(at())).length > 0).toBe(false);
    fs.mkdirSync(at(), { recursive: true, mode: 0o700 });
    expect(await refusal()).toBe(NO_STORE);
    expect(fs.readdirSync(at())).toEqual([]);
  });

  test('a missing table is no store, not an empty one, and is not made', async () => {
    await seed();
    const store = await within(open);
    fs.renameSync(path.join(at(), `${collection}.lance`), path.join(process.env.ORACLE_DATA_DIR!, 'aside.lance'));
    const before = fs.readdirSync(at(), { recursive: true });
    expect(await refusal()).toBe(NO_STORE);
    expect(await refusal(() => within(() => store.search('amber', 5)))).toBe(NO_STORE);
    expect(fs.readdirSync(at(), { recursive: true })).toEqual(before);
  });

  test('a read adds nothing to the folder', async () => {
    await seed();
    const before = fs.readdirSync(at(), { recursive: true }).sort();
    expect(await count()).toBe(1);
    expect(await within(async () => (await open()).search('amber', 5))).toHaveLength(1);
    expect(fs.readdirSync(at(), { recursive: true }).sort()).toEqual(before);
  });

  test('a file in place of the folder is refused', async () => {
    fs.mkdirSync(path.dirname(at()), { recursive: true, mode: 0o700 });
    fs.writeFileSync(at(), '');
    expect(await refusal()).toBe('the vector folder is not safe to open');
  });

  test('removed after opening: refused, not answered from the old handle, and not made again', async () => {
    await seed();
    const store = await within(open);
    expect(await within(() => store.count())).toBe(1);
    fs.renameSync(at(), `${at()}-gone`);
    expect(await refusal(() => within(() => store.count()))).toBe(NO_STORE);
    expect(await refusal(() => within(() => store.search('amber', 5)))).toBe(NO_STORE);
    expect(fs.existsSync(at())).toBe(false);
  });

  test('replaced after opening: the held store answers from the new folder', async () => {
    await seed();
    const store = await within(open);
    fs.renameSync(at(), `${at()}-old`);
    await seed([{ id: 'n2', text: 'made-up amber' }, { id: 'n3', text: 'made-up birch' }]);
    expect(await within(() => store.count())).toBe(2);
    expect((await within(() => store.search('amber', 1))).map((hit) => hit.id)).toEqual(['n2']);
  });

  test('removed while a search waits for the embedder: refused, nothing made', async () => {
    await seed();
    const answer = local.answer;
    local.answer = (input, request) => { fs.renameSync(at(), `${at()}-gone`); return answer(input, request); };
    try { expect(await refusal(() => within(async () => (await open()).search('amber', 5)))).toBe(NO_STORE); } finally { local.answer = answer; }
    expect(fs.existsSync(at())).toBe(false);
  });
});
