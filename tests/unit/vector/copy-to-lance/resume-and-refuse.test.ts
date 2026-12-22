// #3458: stopped and run again; a count or id set that does not match, and a target this command did not make, are errors.
import '@tests/_support/own-data-dir.ts';
import { expect, test } from 'bun:test';
import * as lancedb from '@lancedb/lancedb';
import { parseLanceArgs } from '@/cli/commands/vectors-lance.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { copied, note, world } from '@tests/_support/copy-lance-kit.ts';
import { filesWith, openStore } from '@tests/_support/two-engines-kit.ts';

async function onTarget(to: string, work: (table: lancedb.Table) => Promise<unknown>) {
  const db = await lancedb.connect(to), table = await db.openTable('main');
  await work(table);
  table.close(); db.close();
}

test('a second run writes nothing; after changes it brings the copy in line, and what left is off the disk', async () => {
  const w = world();
  await w.add('main', [note('a'), note('b', undefined, 'zebra-before'), note('gone-id', undefined, 'otter-gone'), note('turns-private', undefined, 'heron-turned')]);
  await w.copy();
  const again = (await w.copy()).collections[0]!;
  expect([again.added, again.replaced, again.removed]).toEqual([0, 0, 0]);
  await w.add('main', [note('b', undefined, 'ibis-after'), note('c')]);
  await w.remove('main', ['gone-id']);
  w.addNotes('relic', 'turns-private');
  const third = (await w.copy()).collections[0]!;
  expect([third.added, third.replaced, third.removed, third.error]).toEqual([1, 1, 2, undefined]);
  expect([...(await copied(w.to, 'main')).keys()].sort()).toEqual(['a', 'b', 'c']);
  for (const old of ['zebra-before', 'otter-gone', 'heron-turned', 'gone-id', 'turns-private']) expect(filesWith(w.to, old)).toEqual([]);
});

test('a run that stopped part way goes on where it was', async () => {
  const w = world();
  await w.add('main', Array.from({ length: 50 }, (_, i) => note(`n${i}`)));
  await w.copy();
  await onTarget(w.to, (table) => table.delete("id > 'n2'"));
  const rest = (await w.copy({ batch: 7 })).collections[0]!;
  expect([rest.added > 0, rest.replaced, rest.error]).toEqual([true, 0, undefined]);
  expect((await copied(w.to, 'main')).size).toBe(50);
});

test('a row twice in the target fails the end check, naming the collection', async () => {
  const w = world();
  await w.add('main', [note('a'), note('b')]);
  await w.copy();
  await onTarget(w.to, async (table) => table.add(await table.query().where("id = 'a'").toArray().then((rows) => rows.map((row) => ({ id: row.id, text: row.text, metadata: row.metadata, vector: Array.from(row.vector as Iterable<number>) })))));
  const result = await w.copy();
  expect([result.ok, result.collections[0]!.error]).toEqual([false, 'the target holds 3 row(s), 2 were to be copied']);
  expect(w.lines.join('\n')).toContain('ERROR main:');
});

test('a table this command did not make, another model, an unknown model and an absent source are refused', async () => {
  const w = world();
  await w.add('main', [note('a')]);
  await w.copy();
  await expect(w.copy({ models: { main: 'other-model' } })).rejects.toThrow('another model');
  await expect(w.copy({ models: {} })).rejects.toThrow('--model main=');
  await expect(w.copy({ from: `${w.from}.absent` })).rejects.toThrow('does not exist');
  const other = world();
  await other.add('main', [note('a')]);
  const theirs = openStore('lancedb', other.to, 'main');
  await theirs.addDocuments([note('theirs')]);
  await expect(other.copy()).rejects.toThrow('did not make');
  expect([...(await copied(other.to, 'main')).keys()]).toEqual(['theirs']);
});

test('the model is read from the identity record beside the source', async () => {
  const w = world();
  await w.add('main', [note('a')]);
  const { EmbedderIdentityGuard } = await import('@/vector/embedder-identity.ts');
  await new EmbedderIdentityGuard({ adapterName: 'sqlite-vec', collectionName: 'main', storagePath: w.from, modelName: 'recorded-model', embedder: { name: 'x', dimensions: 8 } }).check();
  expect((await w.copy({ models: {} })).collections[0]!.model).toBe('recorded-model');
});

test('the arguments must say which spaces are private, and name both stores', () => {
  const undo = setEnv({ ORACLE_PRIVATE_SPACES: undefined });
  const base = ['--from', 'v.db', '--db', 'o.db', '--to', 'out'];
  expect(parseLanceArgs(base)).toBeNull();
  expect(parseLanceArgs([...base, '--no-private-spaces'])).toMatchObject({ privateSpaces: [], apply: false });
  expect(parseLanceArgs([...base, '--private', 'Relic,maple', '--apply', '--model', 'main=m:1'])).toMatchObject({ privateSpaces: ['relic', 'maple'], apply: true, models: { main: 'm:1' } });
  expect(parseLanceArgs(['--from', 'v.db', '--no-private-spaces'])).toBeNull();
  expect(parseLanceArgs([...base, '--no-private-spaces', '--force'])).toBeNull();
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  expect(parseLanceArgs(base)).toMatchObject({ privateSpaces: ['relic'] });
  expect(parseLanceArgs([...base, '--no-private-spaces'])).toBeNull();
  undo();
});
