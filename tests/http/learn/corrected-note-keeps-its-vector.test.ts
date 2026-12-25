// A corrected note has the vector of the words it has now, or none: beside a collection that no run has filled, when older words come last, when it is saved
// again without a change, and with the job queue.
import { configure, correct, embedder, nextRun, startVectors, stored, storedWords, tell, withLearnRoutes } from './_told-kit.ts';
import { expect, test } from 'bun:test';

withLearnRoutes();

test('a second collection that no run has filled costs it nothing', async () => {
  await startVectors();
  configure({ more: 'second' });
  try {
    const told = await tell('The spare key is under the green pot.');
    expect(await correct(told.id, 'Somchai next door keeps the spare key.')).toBe(200);
    expect((await storedWords()).join()).toContain('Somchai next door keeps the spare key.');
  } finally { configure(); }
});

test('corrected while the embedder has the old words: the new ones stay, also when the old ones come last', async () => {
  embedder.before = async () => {
    embedder.before = async () => undefined;
    const { sqlite } = await import('@/db/index.ts');
    const { id } = sqlite.query('SELECT id FROM oracle_documents ORDER BY rowid DESC LIMIT 1').get() as { id: string };
    expect(await correct(id, 'The boat leaves at ten.')).toBe(200);
  };
  expect(await tell('The boat leaves at nine.')).toMatchObject({ status: 200, embedding: 'ok' });
  const words = (await storedWords()).join();
  expect(words).toContain('The boat leaves at ten.');
  expect(words).not.toContain('The boat leaves at nine.');
});

test('saved again with the same words while no embedder answers: the next index run embeds it', async () => {
  const told = await tell('The bins go out on Tuesday.');
  expect(await correct(told.id, 'The bins go out on Friday.')).toBe(200);
  await nextRun({ run: true });
  embedder.down = true;
  expect(await correct(told.id, 'The bins go out on Friday.')).toBe(200);
  expect(await stored()).not.toContain(told.id);
  expect((await nextRun()).embeds).toEqual([told.id]);
}, 20_000);

test('ORACLE_EMBEDDING_MODEL may be the name of the model: a told note is on the list all the same', async () => {
  await nextRun({ run: true });
  process.env.ORACLE_EMBEDDING_MODEL = 'made-up-embedder';
  try { expect(await tell('The plumber is called Lek.')).toMatchObject({ status: 200, embedding: 'ok' }); } finally { delete process.env.ORACLE_EMBEDDING_MODEL; }
  expect((await nextRun()).embeds).toEqual([]);
});

test('with the job queue it gives up its old words at once: the daemon that embeds the new ones may be long in coming', async () => {
  const told = await tell('The cat of the neighbour is called Mali.');
  expect(await stored()).toContain(told.id);
  process.env.ORACLE_INDEXER_ENQUEUE = '1';
  try { expect(await correct(told.id, 'The cat of the neighbour is called Somo.')).toBe(200); } finally { delete process.env.ORACLE_INDEXER_ENQUEUE; }
  expect(await stored()).not.toContain(told.id);
});
