// The process ends while a first write waits for the lock: no table is made, and the database stays closed (#3436).
import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { catchUpIdle, folderOf, local, send } from '@tests/_support/private-live-kit.ts';
import { reindex } from '@tests/_support/private-live-notes.ts';
import { endProcess, expectDatabaseUntouched } from '@tests/_support/private-shutdown.ts';

afterAll(local.stop);

test('no table is made after the shutdown, however long the write waited', async () => {
  fs.mkdirSync(folderOf('relic'), { recursive: true, mode: 0o700 });
  const lock = new Database(path.join(folderOf('relic'), 'change.lock'), { create: true });
  lock.exec('BEGIN IMMEDIATE');
  await reindex('relic', { waiting: 'made-up amber' });
  await send('relic', 'GET', '/api/tiers');
  while (local.asked.length === 0) await Bun.sleep(5);
  await Bun.sleep(200); // embedded, and at the lock
  await endProcess();
  lock.close();
  await catchUpIdle();
  expect(fs.existsSync(path.join(folderOf('relic'), 'private_docs.lance'))).toBe(false);
  expectDatabaseUntouched('waiting');
});
