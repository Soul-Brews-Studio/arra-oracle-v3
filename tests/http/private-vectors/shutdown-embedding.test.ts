// The process ends while a job embeds: the job writes nothing after it and the database stays closed (#3436).
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { catchUpIdle, embedAnswer, folderOf, local, send } from '@tests/_support/private-live-kit.ts';
import { reindex } from '@tests/_support/private-live-notes.ts';
import { endProcess, expectDatabaseUntouched } from '@tests/_support/private-shutdown.ts';

afterAll(local.stop);

test('a job that was embedding neither writes a vector nor opens the database again', async () => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  local.answer = async (input, request) => { await held; return embedAnswer(input, request); };
  await reindex('relic', { embedding: 'made-up amber' });
  await send('relic', 'GET', '/api/tiers');
  while (local.asked.length === 0) await Bun.sleep(5);
  await endProcess();
  answer();
  await catchUpIdle();
  expect(fs.existsSync(folderOf('relic'))).toBe(false);
  expectDatabaseUntouched('embedding');
});
