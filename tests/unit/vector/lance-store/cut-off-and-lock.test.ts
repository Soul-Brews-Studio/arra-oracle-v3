// A removal waits for the store's lock, a cut-off first write is no table, and who holds the lock is said (#3436).
import { afterAll, expect, test } from 'bun:test';
import * as lancedb from '@lancedb/lancedb';
import fs from 'node:fs';
import path from 'node:path';
import { changeLanceTable, lockWait, underStoreLock } from '@/vector/lance-change.ts';
import { modelRecordPath } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const wait = lockWait.ms;
afterAll(() => { lockWait.ms = wait; });
const place = () => path.join(tempDir('private-lock-'), 'private-vectors', 'relic');
const spec = (dir: string) => ({ dir, collection: 'private_docs', embedder: { dimensions: 2, embed: async () => [] }, model: 'fake-embed', ownerOnly: true });
const removal = (gone: string[], done: string[]) => ({ stamp: 'relic', rows: [], gone, still: (ids: string[]) => new Set(ids), done: (ids: string[]) => { done.push(...ids); } });
/** Holds the lock of `dir` until the returned function is called. */
async function hold(dir: string): Promise<() => Promise<void>> {
  let release!: () => void, taken!: () => void;
  const locked = new Promise<void>((resolve) => { taken = resolve; });
  const held = underStoreLock(dir, () => new Promise<void>((resolve) => { release = resolve; taken(); }));
  await locked;
  return async () => { release(); await held; };
}

test('a removal with no table yet waits for who holds the lock: a first write may be making it', async () => {
  const dir = place(), done: string[] = [];
  const release = await hold(dir);
  const removed = changeLanceTable(spec(dir), removal(['made-up-note'], done));
  await Bun.sleep(150);
  expect(done).toEqual([]);
  await release();
  await removed;
  expect(done).toEqual(['made-up-note']);
});

test('a removal where no folder was ever made makes none', async () => {
  const dir = place(), done: string[] = [];
  await changeLanceTable(spec(dir), removal(['made-up-note'], done));
  expect([done, fs.existsSync(dir)]).toEqual([['made-up-note'], false]);
});

test('a first write that left only the staging file is started again', async () => {
  const dir = place(), versions = path.join(dir, 'private_docs.lance', '_versions');
  await underStoreLock(dir, async () => {});
  fs.mkdirSync(versions, { recursive: true });
  fs.writeFileSync(path.join(versions, '18446744073709551614.manifest#1'), 'cut off');
  fs.writeFileSync(modelRecordPath(dir, 'private_docs'), JSON.stringify({ model: 'fake-embed', dimensions: 2 }));
  const done: string[] = [];
  await changeLanceTable(spec(dir), { ...removal([], done), rows: [{ id: 'made-up-note', vector: [1, 0] }] });
  const db = await lancedb.connect(dir);
  expect(await (await db.openTable('private_docs')).countRows()).toBe(1);
  db.close();
});

test('a wait that runs out says who holds the lock', async () => {
  const dir = place();
  const release = await hold(dir);
  lockWait.ms = 100;
  await expect(underStoreLock(dir, async () => {})).rejects.toThrow(new RegExp(`busy: held by process ${process.pid} \\([a-z -]+\\) since \\d{4}-`));
  lockWait.ms = wait;
  await release();
});
