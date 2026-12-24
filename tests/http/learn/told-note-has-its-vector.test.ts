// A note told over POST /api/learn (`arra learn`, the MCP proxy, Studio) has its vector when the answer comes, so that search by meaning
// knows it a second later. It had none, and beside notes with a vector it was not found.
import { configure, embedder, nextRun, startVectors, stored, tell, VECTORS, withLearnRoutes } from './_told-kit.ts';
import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';

withLearnRoutes();

test('with search by meaning off, nothing is embedded and no vector file is made', async () => {
  expect(await tell('The ferry to the island leaves at nine.')).toMatchObject({ status: 200, embedding: 'skipped' });
  expect(embedder.given).toEqual([]);
  expect(existsSync(VECTORS)).toBe(false);
});

test('with search by meaning on, the vector is there when the answer comes', async () => {
  await startVectors();
  expect(existsSync(VECTORS)).toBe(true);
  const told = await tell('ป้านกย้ายไปอยู่ระยองแล้ว');
  expect(told).toMatchObject({ status: 200, embedding: 'ok' });
  expect(embedder.given.join('\n')).toContain('ป้านกย้ายไปอยู่ระยองแล้ว');
  expect(embedder.given.join('\n')).not.toContain('arra_id'); // the words of the note, not the head of its file
  expect(await stored()).toEqual([told.id]);
});

test('the next index run knows it: the vector is the one that run would write', async () => {
  await nextRun({ run: true }); // from here on there is a list
  const told = await tell('The plumber comes on Thursday, his name is Lek.');
  expect(told).toMatchObject({ status: 200, embedding: 'ok' });
  expect(await nextRun()).toEqual({ embeds: [], takesAway: [] });
});

test('a note of a private space gets none, and its words never reach the embedder', async () => {
  const before = await stored();
  expect(await tell('a word of the cedar space', { 'x-oracle-tenant': 'cedar', 'x-oracle-tenant-token': 'a-made-up-token' })).toMatchObject({ status: 200, embedding: 'skipped' });
  expect(embedder.given).toEqual([]);
  expect(await stored()).toEqual(before);
});

test('when the embedder is gone the note is stored all the same, and the answer says so', async () => {
  embedder.down = true;
  const told = await tell('The spare key is under the blue pot.');
  expect(told).toMatchObject({ status: 200, embedding: 'failed' });
  const { sqlite } = await import('@/db/index.ts');
  expect((sqlite.prepare('SELECT content FROM oracle_fts WHERE id = ?').get(told.id) as { content: string }).content).toContain('blue pot');
  expect(JSON.stringify(told)).not.toContain('http://'); // no address, no stack
}, 20_000);

test('with every collection switched off the note is stored, and that is no error', async () => {
  configure({ enabled: false });
  try { expect(await tell('The bakery is closed on Mondays.')).toMatchObject({ status: 200, embedding: 'skipped' }); } finally { configure(); }
});
