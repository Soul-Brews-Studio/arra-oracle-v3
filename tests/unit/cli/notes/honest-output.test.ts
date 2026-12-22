// #3456: what the output must not claim. Vectors are not all recorded, and old search rows still hold note text.
import { expect, test } from 'bun:test';
import { seedNote, world } from './_kit.ts';

const seeded = () => world((s) => {
  seedNote(s, 'a'); seedNote(s, 'b');
  s.run("INSERT INTO search_log (query, created_at, results) VALUES ('q', 1, '[{\"id\":\"a\",\"snippet\":\"first words of a\"}]')");
});

test('no record of a vector is not "none": it says what is not recorded and how to be sure', async () => {
  for (const args of [['remove', '--space', 'default', 'a'], ['empty-space', '--space', 'default']]) {
    const { out } = await seeded().run(...args);
    expect(out).not.toContain('no vector run is needed');
    expect(out).not.toContain('vectors: 0');
    expect(out).toContain('oracle_learn');
    expect(out).toContain('index-model.ts <model> --force');
  }
});

test('the vectors of notes a run removed earlier are still counted', async () => {
  const w = seeded();
  w.use((s) => { s.run("INSERT INTO vector_index_manifest (id, chunk_id, source_file, model_key, content_hash, updated_at, indexed_at) VALUES ('1', 'long-gone', 'f', 'bge-m3', 'h', 1, 1)"); });
  expect((await w.run('empty-space', '--space', 'default')).out).toContain('1 vector(s) recorded for notes that are gone already');
});

test('search rows that hold note text are counted by remove and empty-space, dry and after', async () => {
  const said = '1 search_log row(s) still hold the first words of notes; this command does not clear them: notes strip-snippets';
  expect((await seeded().run('remove', '--space', 'default', 'a')).out).toContain(said);
  expect((await seeded().apply('empty-space', '--space', 'default')).out).toContain(said);
});
