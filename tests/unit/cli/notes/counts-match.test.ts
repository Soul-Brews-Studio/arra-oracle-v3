// #3456: what the dry run counts is what --apply removes, table by table: a note listed in two spaces, a plugin table that
// goes with its note, copies that go live again. The audit line names every table that was touched.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { removeNotes } from '@/cli/notes/remove.ts';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { addPointer, notes, seedNote, world, type Conn } from './_kit.ts';

const seed = (s: Conn['sqlite']) => {
  seedNote(s, 'x', 'blue'); seedNote(s, 'y', 'blue'); seedNote(s, 'mine'); seedNote(s, 'copy', 'blue');
  addPointer(s, 'default', 'across', 'x'); addPointer(s, 'default', 'across', 'mine');
  s.query("UPDATE oracle_documents SET superseded_by = 'x', superseded_at = 1, superseded_reason = ? WHERE id = 'copy'").run(DUP_REASON);
  s.run('CREATE TABLE plugin_marks (id INTEGER PRIMARY KEY, note TEXT REFERENCES oracle_documents(id) ON DELETE CASCADE)');
  s.run("INSERT INTO plugin_marks (note) VALUES ('x'), ('x'), ('mine')");
};
const rows = (s: Conn['sqlite'], table: string) => (s.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const TABLES = ['oracle_documents', 'oracle_entity_links', 'oracle_fts', 'oracle_text_fingerprint', 'node_field', 'oracle_thai_entities', 'oracle_document_content', 'indexing_jobs', 'plugin_marks'];

for (const [name, args] of [['remove', ['remove', '--space', 'blue', 'x']], ['remove, batches', ['empty-space', '--space', 'blue']]] as const) {
  test(`${name}: counted and removed are the same, and nothing is left`, async () => {
    const w = world(seed);
    const counted = w.use((s) => TABLES.map((table) => rows(s, table)));
    const dry = (await w.run(...args)).out;
    const done = await w.apply(...args);
    expect({ code: done.code, err: done.err }).toEqual({ code: 0, err: '' });
    const after = w.use((s) => TABLES.map((table) => rows(s, table)));
    const before = w.audit().at(-1)!.before!;
    const said = (table: string) => before.filter((count) => count.table === table || count.table === `${table} (linked table, goes with the note)`).reduce((sum, count) => sum + count.rows, 0);
    expect(TABLES.map((table, i) => [table, said(table)])).toEqual(TABLES.map((table, i) => [table, counted[i]! - after[i]!]));
    expect(dry).toContain('plugin_marks (linked table, goes with the note)');
    expect(dry).toMatch(/oracle_pointer_index \(lists\) +space default +1\n/);
    // The copy is in the emptied space too: only the single removal leaves it to go live.
    expect(before.map((count) => count.table).includes('oracle_documents (copies that go live again, row stays)')).toBe(name === 'remove');
    w.use((s) => {
      expect(notes(s)).toContain('mine');
      expect(s.query("SELECT doc_ids FROM oracle_pointer_index WHERE id = 'default:topic:across'").values()).toEqual([['["mine"]']]);
    });
  });
}

test('a table that refers to a note and does not let it go: refused, by name, nothing changed', async () => {
  const w = world((s) => { seedNote(s, 'a'); s.run('CREATE TABLE plugin_keeps (note TEXT REFERENCES oracle_documents(id))'); s.run("INSERT INTO plugin_keeps VALUES ('a')"); });
  const { code, err } = await w.run('remove', '--space', 'default', 'a');
  expect(code).toBe(1);
  expect(err).toContain('plugin_keeps');
  expect(w.use(notes)).toEqual(['a']);
});

test('several batches: an id listed in another space leaves that list too', async () => {
  const w = world(seed);
  const sqlite = new Database(w.dbPath);
  await removeNotes(sqlite, 'blue', ['x', 'y'], { batch: 1 });
  sqlite.close();
  w.use((s) => expect(s.query("SELECT doc_ids FROM oracle_pointer_index WHERE id = 'default:topic:across'").values()).toEqual([['["mine"]']]));
});
