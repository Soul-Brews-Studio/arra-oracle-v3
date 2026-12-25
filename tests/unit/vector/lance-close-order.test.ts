// The order that must hold, forced with a barrier rather than hoped for: nothing on a LanceDB handle is closed while it works,
// also not between a caller's two calls, and the read store neither. Real LanceDB, made-up rows.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { closeLanceStores, lanceStoreFor, modelRecordPath } from '@/vector/lance-store.ts';

function barrier() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { open, opened };
}
const docs = [{ id: 'a', document: 'made up', metadata: {}, vector: [1, 0] }];
const slow = (wait: () => Promise<unknown>) => ({ name: 'slow', dimensions: 2, async embed() { await wait(); return [[1, 0]]; } });

test('a caller that awaits one query and starts the next does not get its table closed under the second', async () => {
  const gate = barrier();
  const store = new LanceDBAdapter('rows', tempDir('lance-order-'), slow(() => gate.opened));
  await store.addDocuments(docs);
  const first = store.query('made up');
  const closing = store.close(); // waits for the first query
  gate.open();
  await first;
  const second = await store.query('made up'); // at once: the close must be over, or wait its turn
  expect(second.ids).toEqual(['a']);
  await closing;
  await store.close();
});

test('a query that comes while a close waits runs on a handle of its own, after the close', async () => {
  const gate = barrier();
  const store = new LanceDBAdapter('rows', tempDir('lance-order-'), slow(() => gate.opened));
  await store.addDocuments(docs);
  const handle = () => (store as unknown as { db: unknown }).db;
  const before = handle(), first = store.query('made up'), closing = store.close(), second = store.query('made up');
  gate.open();
  expect([(await first).ids, (await second).ids]).toEqual([['a'], ['a']]);
  await closing;
  expect(handle()).not.toBe(before);
  await store.close();
});

test('past the limit the handle is left open and said so, new work is refused, and it closes when the work is done', async () => {
  const gate = barrier();
  const store = new LanceDBAdapter('rows', tempDir('lance-order-'), slow(() => gate.opened));
  await store.addDocuments(docs);
  store.closeWaitMs = 20;
  const said: string[] = [], warn = console.warn;
  console.warn = (line: string) => { said.push(line); };
  const held = store.query('made up');
  try { await store.close(); } finally { console.warn = warn; }
  expect(said.join('\n')).toContain('still working');
  // not expect().rejects: bun waits for it in a busy loop, for ever when the promise never settles
  const refused = store.query('made up').then(() => 'answered', (error: Error) => error.message);
  expect(await Promise.race([refused, Bun.sleep(2000).then(() => 'still waiting')])).toContain('closing');
  gate.open();
  expect((await held).ids).toEqual(['a']);
  expect((store as unknown as { db: unknown }).db).toBeNull();
});

test('a connect while a close waits outlives it: the caller reads its rows, never none', async () => {
  const gate = barrier();
  const store = new LanceDBAdapter('rows', tempDir('lance-order-'), slow(() => gate.opened));
  await store.addDocuments(docs);
  const held = store.query('made up'), closing = store.close(), connecting = store.connect();
  gate.open();
  await Promise.all([held, closing, connecting]);
  expect((await store.getAllMetadata()).ids).toEqual(['a']);
  await store.close();
});

test('the read store: closing all stores while a count runs closes nothing before the count is done', async () => {
  const dir = tempDir('lance-order-'), embedder = slow(async () => {});
  const writer = new LanceDBAdapter('rows', dir, embedder);
  await writer.addDocuments(docs);
  await writer.close();
  fs.writeFileSync(modelRecordPath(dir, 'rows'), JSON.stringify({ model: 'slow', dimensions: 2 }));
  const store = await lanceStoreFor({ dir, collection: 'rows', embedder, model: 'slow' });

  const probe = await (await import('@lancedb/lancedb')).connect(dir);
  const table = await probe.openTable('rows'), proto = Object.getPrototypeOf(table) as { countRows: () => Promise<number>; close: () => void };
  table.close(); probe.close();
  const { countRows, close } = proto, gate = barrier(), started = barrier(), order: string[] = [];
  proto.countRows = async function (this: unknown) { started.open(); await gate.opened; const n = await countRows.call(this); order.push('counted'); return n; };
  proto.close = function (this: unknown) { order.push('closed'); close.call(this); };
  try {
    const count = store.count().catch((error: Error) => error.message);
    await started.opened;
    const closing = closeLanceStores();
    await Bun.sleep(20);
    expect(order).toEqual([]);
    gate.open();
    expect(await count).toBe(1);
    await closing;
    expect(order).toEqual(['counted', 'closed']);
  } finally { Object.assign(proto, { countRows, close }); }
});
