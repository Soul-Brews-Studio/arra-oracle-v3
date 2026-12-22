// What was removed from a LanceDB table is in no file after pruneToNewest, also when the machine pauses inside the call. Made-up rows.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import * as lancedb from '@lancedb/lancedb';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pruneToNewest } from '@/vector/adapters/lance-prune.ts';

const row = (id: string, text: string) => ({ id, text, vector: [1, 0, 0, 0] });
const filesWith = (dir: string, text: string) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && fs.readFileSync(path.join(entry.parentPath, entry.name)).includes(text)).map((entry) => entry.name);

/** The removed row shares its data file with a row that stays, and there is a second small file for compaction to join. */
async function removed() {
  const dir = tempDir('lance-prune-'), db = await lancedb.connect(dir);
  const table = await db.createTable('rows', [row('gone', 'zebra-secret'), row('kept', 'otter')]);
  await table.add([row('late', 'late words')]);
  await table.delete("id = 'gone'");
  return { dir, db, table };
}

/** The machine pauses for 5 ms between the caller's reading of the clock and the library's. */
const stalled = (table: lancedb.Table, calls = { n: 0 }) => ({
  listVersions: () => table.listVersions(),
  optimize: (options?: Parameters<lancedb.Table['optimize']>[0]) => {
    calls.n++;
    for (const end = performance.now() + 5; performance.now() < end;);
    return table.optimize(options);
  },
});

test('why: with the cutoff at "now" a pause keeps the old text, and optimize says nothing', async () => {
  const { dir, db, table } = await removed();
  const options = { cleanupOlderThan: new Date() };
  await stalled(table).optimize(options);
  expect((await table.listVersions()).length).toBeGreaterThan(1);
  expect(filesWith(dir, 'zebra-secret')).not.toEqual([]);
  table.close(); db.close();
});

test('100 removals with a pause inside the prune: no file holds the text, one version is left, at the first try', async () => {
  for (let round = 0; round < 100; round++) {
    const { dir, db, table } = await removed(), calls = { n: 0 };
    await pruneToNewest(stalled(table, calls));
    expect([round, filesWith(dir, 'zebra-secret'), (await table.listVersions()).length, calls.n]).toEqual([round, [], 1, 1]);
    expect((await table.query().toArray()).map((r) => r.id).toSorted()).toEqual(['kept', 'late']); // the newest version stays
    table.close(); db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 240_000);

test('a prune that leaves two versions is tried three times and then throws', async () => {
  let calls = 0;
  const table = { optimize: async () => { calls++; return {} as never; }, listVersions: async () => [{}, {}] as never };
  await expect(pruneToNewest(table)).rejects.toThrow('still on disk after 3 prunes (2 left)');
  expect(calls).toBe(3);
});

test('a reader in another handle, on a version that is pruned away: an error or its old rows, never others; the newest works', async () => {
  const { dir, db, table } = await removed();
  const other = await lancedb.connect(dir), reader = await other.openTable('rows');
  const held = await reader.version();
  const seen: Record<string, number> = {};
  const look = async (label: string) => {
    const answer = await reader.query().toArray().then((rows) => rows.map((r) => `${r.id}:${r.text}`).toSorted().join(','), () => 'error');
    seen[`${label} ${answer}`] = (seen[`${label} ${answer}`] ?? 0) + 1;
    return answer;
  };
  await reader.checkout(held); // pinned, as a query that began before the removal is
  await table.add([row('more', 'newer')]);
  await table.delete("id = 'late'");
  const during = Promise.all(Array.from({ length: 20 }, () => look('during')));
  await pruneToNewest(table);
  const old = 'kept:otter,late:late words';
  for (const answer of await during) expect(['error', old]).toContain(answer);
  expect(['error', old]).toContain(await look('after'));
  await reader.checkoutLatest(); // what the adapter does before a read, and again before its one retry
  expect(await look('latest')).toBe('kept:otter,more:newer');
  console.log('[lance-prune] reader on a pruned version', JSON.stringify(seen));
  reader.close(); other.close(); table.close(); db.close();
});
