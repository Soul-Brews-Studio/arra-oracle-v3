// A deleted note is not found by its meaning either. A told note's vector was on no index run's list, so no later run took it away: the note was the first hit
// of a search, with its whole text, after it was deleted (see also delete-leaves-no-derived-rows.test.ts).
import { configure, correct, embedder, forget, nextRun, startVectors, store, stored, tell, withLearnRoutes } from './_told-kit.ts';
import { expect, test } from 'bun:test';

withLearnRoutes();

test('its vector goes when the note goes', async () => {
  await startVectors();
  const kept = await tell('Aunt Nok lives in Rayong now.'), gone = await tell('The code of the shed is four four one seven.');
  expect((await stored()).sort()).toEqual([kept.id, gone.id].sort());
  expect(await forget(gone.id)).toBe(200);
  expect(await stored()).toEqual([kept.id]);
});

test('a note deleted while its vector is being made gets none', async () => {
  const before = await stored();
  const { sqlite } = await import('@/db/index.ts');
  embedder.before = async () => {
    const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE superseded_at IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as { id: string };
    expect(await forget(id)).toBe(200);
  };
  expect(await tell('Deleted before anybody could read it.')).toMatchObject({ status: 200, embedding: 'skipped' });
  expect(await stored()).toEqual(before);
});

test('nor in a second collection: the daemon that embeds later fills every one', async () => {
  configure({ more: 'second' });
  try {
    const gone = await tell('The code of the gate is nine nine two one.'), changed = await tell('The bins go out on Tuesday.'), kept = await tell('Aunt Nok has a new phone.');
    const second = await store('second');
    await second.ensureCollection();
    await second.addDocuments([gone, changed, kept].map(({ id }) => ({ id, document: 'as it was told', metadata: {} })));
    expect(await forget(gone.id)).toBe(200);
    expect(await correct(changed.id, 'The bins go out on Friday.')).toBe(200);
    expect(await stored('second')).toEqual([kept.id]); // the run of that collection embeds the corrected words
    expect(await stored()).not.toContain(gone.id);
    expect(await stored()).toContain(changed.id);
  } finally { configure(); }
});

test('a vector that could not be taken away at once goes with the next index run', async () => {
  await nextRun({ run: true });
  const told = await tell('The neighbour feeds the cat until Sunday.');
  const { sqlite } = await import('@/db/index.ts');
  const { softDeleteLearning } = await import('@/routes/learn/crud.ts');
  expect(softDeleteLearning(told.id).status).toBe(200); // the row only, as when the vector file was locked
  expect(sqlite.query('SELECT superseded_at AS at FROM oracle_documents WHERE id = ?').get(told.id)).toMatchObject({ at: expect.any(Number) });
  expect(await stored()).toContain(told.id);
  expect((await nextRun({ run: true })).takesAway).toEqual([told.id]);
  expect(await stored()).not.toContain(told.id);
});
