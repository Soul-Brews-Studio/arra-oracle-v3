// A child process for lance-close.test.ts: it closes LanceDB handles while they are at work, on a made-up table, and says
// after each round that it is still alive. A round it does not report is a crash of bun.
import { LanceDBAdapter, resetVersionCleanupStateForTests } from '@/vector/adapters/lancedb.ts';
import { closeLanceStores, lanceStoreFor, modelRecordPath } from '@/vector/lance-store.ts';
import fs from 'node:fs';
import type { EmbeddingProvider } from '@/vector/types.ts';

const [dir, mode, from, to] = process.argv.slice(2) as [string, 'close' | 'drop' | 'read' | 'exit' | 'chain' | 'store', string, string];
const embedder: EmbeddingProvider = { name: 'made-up', dimensions: 8, async embed(texts) { return texts.map(() => [1, 0, 0, 0, 0, 0, 0, 0]); } };
const docs = Array.from({ length: 10_000 }, (_, i) => ({ id: `row-${i}`, document: `made-up ${i}`, metadata: {}, vector: Array.from({ length: 8 }, (_, d) => (i + d) % 7) }));

const spin = (ms: number) => { for (const end = performance.now() + ms; performance.now() < end;); };

if (mode === 'store') { // four searchers on the read store while everything is closed, again and again
  const writer = new LanceDBAdapter('rows', dir, embedder);
  await writer.replaceDocuments(docs.slice(0, 200));
  await writer.close();
  fs.writeFileSync(modelRecordPath(dir, 'rows'), JSON.stringify({ model: 'made-up', dimensions: 8 }));
  let on = true;
  const end = Date.now() + 60_000;
  const searchers = Array.from({ length: 4 }, async () => {
    while (on && Date.now() < end) await lanceStoreFor({ dir, collection: 'rows', embedder, model: 'made-up' }).then((store) => store.search('made-up', 5)).catch(() => {});
  });
  for (let round = Number(from); round < Number(to); round++) {
    await Bun.sleep(1 + (round % 5));
    await closeLanceStores();
    console.log(`alive ${round} busy`);
  }
  on = false;
  await Promise.all(searchers);
  process.exit(0);
}

for (let round = Number(from); round < Number(to); round++) {
  if (mode === 'chain') { // one caller, three calls in a row with a little work after each, on a collection not made yet
    const caller = new LanceDBAdapter('not-made', dir, embedder);
    const calls = (async () => {
      // the work sits between the call and its await, and nothing wraps the store's own promise: one more tick would hide the gap
      for (let i = 0; i < 3; i++) { const pending = round % 2 ? caller.getStatsStrict() : caller.listIdsByPrefix(['x']); spin((2 + (round * 7 + i) % 99) / 1000); await pending; }
    })();
    await caller.close();
    await calls; // a call whose handle was closed under it ends the process: seen before any crash is
    await caller.close();
    console.log(`alive ${round} busy`);
    continue;
  }
  const adapter = new LanceDBAdapter('rows', dir, embedder);
  resetVersionCleanupStateForTests(); // the first write of a process starts a cleanup: every round is a first write
  let running = false;
  const clean = adapter.cleanupVersions.bind(adapter);
  adapter.cleanupVersions = (older) => { running = true; return clean(older).finally(() => { running = false; }); };
  await adapter.replaceDocuments(docs);
  if (mode === 'close' || mode === 'drop' || mode === 'exit') { // some small fragments, so the next cleanup has something to merge
    for (let i = 0; i < 4; i++) await adapter.addDocuments(docs.slice(i, i + 1));
    resetVersionCleanupStateForTests();
    await adapter.addDocuments(docs.slice(0, 1));
    await Bun.sleep((round % 4) * 3); // at different places of the cleanup
  } else await Bun.sleep(10);
  const busy = running;
  if (mode === 'exit') { // what a shutdown does when the limit passed: the process ends with the handle open
    console.log(`alive ${round} ${busy ? 'busy' : 'idle'}`);
    process.exit(0);
  }
  if (mode === 'drop') await adapter.deleteCollection();
  if (mode === 'read') { const counting = adapter.getStatsStrict(); await adapter.close(); await counting; }
  await adapter.close();
  console.log(`alive ${round} ${busy ? 'busy' : 'idle'}`);
}
