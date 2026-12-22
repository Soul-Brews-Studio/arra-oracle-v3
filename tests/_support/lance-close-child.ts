// A child process for lance-close.test.ts: it closes LanceDB handles while they are at work, on a made-up table, and says
// after each round that it is still alive. A round it does not report is a crash of bun.
import { LanceDBAdapter, resetVersionCleanupStateForTests } from '@/vector/adapters/lancedb.ts';
import { closeLanceStores, lanceStoreFor, modelRecordPath } from '@/vector/lance-store.ts';
import fs from 'node:fs';
import type { EmbeddingProvider } from '@/vector/types.ts';

const [dir, mode, from, to] = process.argv.slice(2) as [string, 'close' | 'drop' | 'read' | 'store' | 'exit', string, string];
const embedder: EmbeddingProvider = { name: 'made-up', dimensions: 8, async embed(texts) { return texts.map(() => [1, 0, 0, 0, 0, 0, 0, 0]); } };
const docs = Array.from({ length: 10_000 }, (_, i) => ({ id: `row-${i}`, document: `made-up ${i}`, metadata: {}, vector: Array.from({ length: 8 }, (_, d) => (i + d) % 7) }));
if (mode === 'store') fs.writeFileSync(modelRecordPath(dir, 'rows'), JSON.stringify({ model: 'made-up', dimensions: 8 }));

for (let round = Number(from); round < Number(to); round++) {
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
  if (mode === 'store') {
    const store = await lanceStoreFor({ dir, collection: 'rows', embedder, model: 'made-up' });
    const reading = store.search('made-up', 5).catch(() => []);
    await closeLanceStores();
    await reading;
  }
  await adapter.close();
  console.log(`alive ${round} ${busy ? 'busy' : 'idle'}`);
}
