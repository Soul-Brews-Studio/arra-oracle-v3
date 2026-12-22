// After the end of the process has closed the stores, none opens again (#3436): in the HTTP server and in stdio.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { OracleMCPServer } from '@/mcp/server.ts';
import { changePrivateStore, privateStoreFor } from '@/vector/private-store.ts';
import { asRelic, errorOf, fakeEmbedder, relicOn, seedStore } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder(), { dir, undo } = relicOn(local.url), CLOSED = 'the server is shutting down';
afterAll(() => { undo(); local.stop(); });

test('SIGINT on stdio closes them for good, also one that was handed out before', async () => {
  await seedStore(dir, [{ id: 'n1', text: 'made-up amber' }]);
  const before = process.listeners('SIGINT');
  new OracleMCPServer({ readOnly: true });
  const added = process.listeners('SIGINT').filter((listener) => !before.includes(listener));
  expect(added).toHaveLength(1);
  const store = await asRelic(() => privateStoreFor('relic'));
  expect(await asRelic(() => store.count())).toBe(1);

  const exit = process.exit;
  const exited = new Promise<void>((resolve) => { process.exit = (() => resolve()) as never; });
  try { (added[0] as () => void)(); await exited; } finally { process.exit = exit; process.off('SIGINT', added[0] as () => void); }

  for (const work of [() => store.count(), () => store.search('amber', 1), () => privateStoreFor('relic'),
    () => changePrivateStore('relic', { texts: [{ id: 'n2', text: 'late' }], gone: [], still: (ids) => new Set(ids), done: () => {} })]) {
    expect((await errorOf(() => asRelic<Promise<unknown>>(work))).message).toBe(CLOSED);
  }
  fs.renameSync(dir, `${dir}-moved`); // a first write after the end makes no store either
  expect((await errorOf(() => asRelic(() => changePrivateStore('relic', { texts: [{ id: 'n3', text: 'late' }], gone: [], still: (ids) => new Set(ids), done: () => {} })))).message).toBe(CLOSED);
  expect(fs.existsSync(dir)).toBe(false);
});

test('the HTTP server shuts them down the same way', () => {
  expect(fs.readFileSync(path.join(import.meta.dir, '../../../../src/server.ts'), 'utf8')).toMatch(/name: 'vector-stores', run: \(\) => Promise\.all\(\[closeCachedVectorStores\(\), shutDownLanceStores\(\)\]\)/);
});
