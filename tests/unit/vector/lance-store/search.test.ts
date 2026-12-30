// What a search gives back, and what it says when it cannot (#3436). Both ways into the opener.
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import * as lancedb from '@lancedb/lancedb';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { consoleOf, DOORS, embedAnswer, errorOf, fakeEmbedder, relicOn, seedStore, vectorOf } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder();
const UNREADABLE = 'the vector store could not be read', ROWS = [{ id: 'far', text: 'made-up birch' }, { id: 'near', text: 'made-up amber' }];
let undo = () => {};
beforeEach(() => { ({ undo } = relicOn(local.url)); local.answer = embedAnswer; local.asked.length = 0; });
afterEach(async () => { await closeLanceStores(); undo(); });
afterAll(local.stop);

describe.each(DOORS)('$name', ({ collection, dir, open, within }) => {
  const search = (text: string, limit = 5) => within(async () => (await open()).search(text, limit));
  const seed = (rows = ROWS) => seedStore(dir(), rows, collection);
  const addRow = async (row: { id: string; metadata: string }) => {
    const db = await lancedb.connect(dir()), table = await db.openTable(collection);
    await table.add([{ ...row, text: 'x', vector: vectorOf('amber') }]);
    db.close();
  };

  test('nearest first, up to the limit, without the stored text', async () => {
    await seed();
    const hits = await search('find amber');
    expect(hits.map((hit) => hit.id)).toEqual(['near', 'far']);
    expect(hits[0]!.distance).toBeLessThan(0.01);
    expect(Object.keys(hits[0]!).sort()).toEqual(['distance', 'id', 'metadata']);
    expect(await search('find amber', 1)).toHaveLength(1);
  });

  test('an empty table answers nothing without embedding the text', async () => {
    await seed([]);
    expect(await search('find amber')).toEqual([]);
    expect(local.asked).toEqual([]);
  });

  test('rows another process adds later are seen by a held store', async () => {
    await seed();
    const store = await within(open);
    expect(await within(() => store.count())).toBe(2);
    await addRow({ id: 'late', metadata: '{"tenant_id":"relic"}' });
    expect(await within(() => store.count())).toBe(3);
    expect((await within(() => store.search('find amber', 5))).map((hit) => hit.id)).toContain('late');
  });

  test('callers at the same moment, and after a close, all get their answer', async () => {
    await seed();
    const all = async () => (await Promise.all(Array.from({ length: 8 }, () => search('find amber')))).map((hits) => hits[0]?.id);
    expect(new Set(await all())).toEqual(new Set(['near']));
    await closeLanceStores();
    expect(new Set(await all())).toEqual(new Set(['near']));
  });

  test('an embedder failure is one plain error; neither it nor the log has the text, and the next search works', async () => {
    await seed();
    local.answer = (input) => new Response(`cannot embed ${input[0]}`, { status: 500 });
    let error!: Error;
    const printed = await consoleOf(async () => { error = await errorOf(() => search('question-secret amber')); });
    expect(local.asked).toEqual(['question-secret amber']);
    expect(error).toMatchObject({ code: 'vector_store_unavailable', message: 'the private embedder did not answer (500)' });
    expect(`${Bun.inspect(error)}${error.stack}${printed}`).not.toContain('question-secret');
    local.answer = embedAnswer;
    expect((await search('find amber'))[0]!.id).toBe('near');
  });

  test('a row that cannot be read fails the search without repeating what it holds, or where the store is', async () => {
    await seed();
    await addRow({ id: 'bad', metadata: 'storedsecret' });
    let error!: Error;
    const printed = await consoleOf(async () => { error = await errorOf(() => search('find amber')); });
    expect(error.message).toBe(UNREADABLE);
    expect(printed).toContain('[LanceStore] the vector store could not be read: SyntaxError');
    expect(`${error.message}${printed}`).not.toMatch(/storedsecret|relic|made-up-lancedb/);
  });

  test('a broken table is an error, not an empty store', async () => {
    await seed();
    const versions = path.join(dir(), `${collection}.lance`, '_versions');
    for (const name of fs.readdirSync(versions)) fs.writeFileSync(path.join(versions, name), 'broken');
    expect((await errorOf(() => search('find amber'))).message).toBe('the vector store could not be opened');
  });
});
