// #3456: `notes clean` removes what is left of notes that are gone, and nothing of a note that exists.
import { expect, test } from 'bun:test';
import { cleanGoneNotes } from '@/cli/notes/clean.ts';
import { countRows, goneNotes } from '@/cli/notes/counts.ts';
import { learned, pointer, previews, rawDelete, seedMany, seedNote, seedSideRows, tablesHolding, world } from './_kit.ts';

test('left-over rows go in every space; live and superseded notes keep all of theirs', async () => {
  const w = world((s) => {
    for (const id of ['gone', 'live', 'old']) { seedNote(s, id); learned(s, id); }
    seedNote(s, 'gone-blue', 'blue'); seedNote(s, 'live-blue', 'blue');
    s.run("UPDATE oracle_documents SET superseded_by = 'live', superseded_at = 1 WHERE id = 'old'");
    rawDelete(s, 'gone', 'gone-blue');
  });
  const kept = w.use((s) => ['live', 'old', 'live-blue'].map((id) => tablesHolding(s, id)));
  expect(w.use((s) => tablesHolding(s, 'gone'))).toContain('oracle_entity_links');
  const done = await w.apply('clean');
  expect({ code: done.code, err: done.err }).toEqual({ code: 0, err: '' });
  w.use((s) => {
    expect([tablesHolding(s, 'gone'), tablesHolding(s, 'gone-blue')]).toEqual([[], []]);
    expect(['live', 'old', 'live-blue'].map((id) => tablesHolding(s, id))).toEqual(kept);
    expect([pointer(s, 'default', 'shared'), pointer(s, 'default', 'own-gone'), pointer(s, 'blue', 'shared')]).toEqual([['live', 'old'], null, ['live-blue']]);
    expect(previews(s)).toEqual(['gone:false', 'live:true', 'old:true']);
  });
});

test('the dry run counts per table and space, and prints no id, entity or text', async () => {
  const w = world((s) => { seedNote(s, 'gone-1'); seedNote(s, 'gone-2', 'blue'); seedNote(s, 'live'); learned(s, 'gone-1'); rawDelete(s, 'gone-1', 'gone-2'); });
  const { code, out } = await w.run('clean');
  expect(code).toBe(0);
  expect(out).toMatch(/oracle_entity_links +space blue +1\n/);
  expect(out).toMatch(/oracle_entity_links +space default +1\n/);
  expect(out).toMatch(/learn_log \(preview cleared, row stays\) +space default +1\n/);
  expect(out).toContain('dry run: nothing changed');
  for (const word of ['gone-1', 'gone-2', 'Boat', 'boat', 'secret words', 'text of']) expect(out).not.toContain(word);
});

test('many small batches; a note written again between two batches keeps its rows', async () => {
  const w = world((s) => { seedMany(s, 'g', 25); seedNote(s, 'live'); rawDelete(s, ...Array.from({ length: 25 }, (_, i) => `g${i}`)); });
  let pauses = 0;
  await w.use(() => {});
  const { Database } = await import('bun:sqlite');
  const server = new Database(w.dbPath), mine = new Database(w.dbPath);
  try {
    await cleanGoneNotes(mine, { batch: 4, pause: async () => { // the first pause: the server stores g24 again
      if (pauses++ === 0) server.transaction(() => { seedNoteRow(server); })();
    } });
    expect(pauses).toBeGreaterThan(6);
    expect(tablesHolding(mine, 'g24')).toEqual(expect.arrayContaining(['oracle_documents', 'oracle_fts', 'oracle_entity_links', 'oracle_text_fingerprint', 'oracle_pointer_index']));
    expect(tablesHolding(mine, 'g3')).toEqual([]);
    expect(countRows(mine, goneNotes())).toEqual([]);
  } finally { server.close(); mine.close(); }

  function seedNoteRow(s: InstanceType<typeof Database>) {
    s.run("DELETE FROM oracle_entity_links WHERE document_id = 'g24'");
    s.run("DELETE FROM node_field WHERE node_id = 'g24'");
    s.run("DELETE FROM oracle_thai_entities WHERE document_id = 'g24'");
    s.run("DELETE FROM indexing_jobs WHERE doc_id = 'g24'");
    s.run(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('g24', 'default', 'learning', 'g24.md', '[]', 1, 1, 1)`);
    s.run("INSERT INTO oracle_fts (id, content, concepts) VALUES ('g24', 'made up', '')");
    seedSideRows(s, 'g24', 'default');
  }
});

test('a note written between the read of a batch and its delete keeps its rows', async () => {
  const w = world((s) => { seedNote(s, 'back'); seedNote(s, 'gone'); rawDelete(s, 'back', 'gone'); });
  const { Database } = await import('bun:sqlite');
  const server = new Database(w.dbPath), mine = new Database(w.dbPath);
  const query = mine.query.bind(mine);
  let written = false;
  // The first read of left-over rows is the moment the server stores the note again.
  mine.query = ((sql: string) => {
    const statement = query(sql);
    if (!/^SELECT rowid AS r FROM oracle_entity_links/.test(sql)) return statement;
    return { all: (...args: number[]) => {
      const rows = statement.all(...args);
      if (!written) server.run("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('back', 'default', 'learning', 'b.md', '[]', 1, 1, 1)");
      written = true;
      return rows;
    } };
  }) as typeof mine.query;
  try {
    await cleanGoneNotes(mine);
    expect(written).toBe(true);
    expect(tablesHolding(server, 'back')).toContain('oracle_entity_links');
    expect(tablesHolding(server, 'gone')).toEqual([]);
  } finally { server.close(); mine.close(); }
});
