// A child process for lance-shutdown.test.ts: a server's shutdown steps, with a store call that never ends. It says when the SQLite database is closed.
import fs from 'node:fs';
import { closeDb } from '@/db/index.ts';
import { closeStoresForShutdown } from '@/lifecycle/shutdown-stores.ts';
import { registerGracefulShutdown, runShutdownSteps } from '@/lifecycle/shutdown.ts';
import { getEntityStoreForPreset } from '@/vector/factory.ts';

const [dir, marker] = process.argv.slice(2) as [string, string];
const store = getEntityStoreForPreset({ collection: 'rows', model: 'made-up', dataPath: dir, adapter: 'lancedb' } as never) as any;
await store.ensureCollection();
store.table.countRows = () => new Promise(() => {});
void store.getStatsStrict();
registerGracefulShutdown({
  close: () => runShutdownSteps([
    { name: 'vector-stores', run: () => closeStoresForShutdown() },
    { name: 'database', run: () => { closeDb(); fs.writeFileSync(marker, 'closed'); } },
  ]),
});
setInterval(() => {}, 1000);
console.log('ready');
