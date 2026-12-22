// #3456: the output says which vectors the next run deletes and which only a rebuild does.
import { expect, test } from 'bun:test';
import { theseNotes } from '@/cli/notes/counts.ts';
import { vectorsLeft } from '@/cli/notes/vectors-left.ts';
import { seedNote, world } from './_kit.ts';

const manifest = (rows: Array<[string, string]>) => world((s) => {
  seedNote(s, 'a'); seedNote(s, 'b');
  const add = s.query("INSERT INTO vector_index_manifest (id, chunk_id, source_file, model_key, content_hash, updated_at, indexed_at) VALUES (?, ?, 'f', ?, 'h', 1, 1)");
  for (const [model, chunk] of rows) add.run(`${model}:${chunk}`, chunk, model);
});

test('plain rows go with the next run, rows only a named space wrote need a rebuild', () => {
  const w = manifest([['m', 'a'], ['m', 'a:entity:boat'], ['m#space:blue', 'a'], ['n#space:blue', 'a'], ['m', 'b']]);
  expect(w.use((s) => vectorsLeft(s, theseNotes(['a'])))).toEqual({ nextRun: 2, rebuildOnly: 1 });
});

test('the command says it, and never says that there are none', async () => {
  const w = manifest([['m', 'a']]);
  const out = (await w.run('remove', '--space', 'default', 'a')).out;
  expect(out).toContain('1 go with the next run of: bun src/scripts/index-model.ts <model>');
  expect(out).toContain('  a vector run is needed');
  const none = (await w.run('remove', '--space', 'default', 'b')).out;
  expect([none.includes('which does not mean there are none'), none.includes('a vector run is needed')]).toEqual([true, false]);
  expect((await w.apply('remove', '--space', 'default', 'a')).code).toBe(0);
  expect(w.use((s) => s.query('SELECT chunk_id FROM vector_index_manifest').values())).toEqual([['a']]); // the next run needs it
});
