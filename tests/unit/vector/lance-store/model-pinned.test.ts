// A store answers only the model it was made with, and a read never writes that record (#3436). Both ways into the opener.
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import { closeLanceStores, modelRecordPath } from '@/vector/lance-store.ts';
import { DOORS, errorOf, fakeEmbedder, relicOn, seedStore } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder();
const OTHER = 'the vector store was made with another model';
let undo = () => {};
beforeEach(() => { ({ undo } = relicOn(local.url, { ORACLE_VECTOR_IDENTITY_MISMATCH: 'warn' })); }); // today's shared override: no effect here
afterEach(async () => { await closeLanceStores(); undo(); });
afterAll(local.stop);

describe.each(DOORS)('$name', ({ collection, dir, open, within }) => {
  const count = () => within(async () => (await open()).count());
  beforeEach(() => seedStore(dir(), [{ id: 'n1', text: 'made-up amber' }], collection));

  test('another model is refused, also right after the right one opened it, and no text is embedded', async () => {
    expect(await count()).toBe(1);
    process.env.ORACLE_PRIVATE_EMBED_MODEL = 'other-embed';
    expect((await errorOf(count)).message).toBe(OTHER);
    expect((await errorOf(() => within(async () => (await open()).search('amber', 5)))).message).toBe(OTHER);
    expect(local.asked).toEqual([]);
  });

  test('a record changed after opening stops a held store', async () => {
    const store = await within(open);
    fs.writeFileSync(modelRecordPath(dir(), collection), JSON.stringify({ model: 'fake-embed', dimensions: 1024 }));
    expect((await errorOf(() => within(() => store.count()))).message).toBe(OTHER);
  });

  test.each([['missing', null], ['broken', '{'], ['empty', '{}'], ['null', 'null']])('a %s record is refused and stays as it is', async (_name, body) => {
    const file = modelRecordPath(dir(), collection);
    if (body === null) fs.unlinkSync(file); else fs.writeFileSync(file, body);
    expect((await errorOf(count)).message).toBe('the vector store does not say which model it was made with');
    expect(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null).toBe(body);
  });
});
