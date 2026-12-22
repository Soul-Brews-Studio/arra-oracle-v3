// #3456: a note edited after the backup was checked and before its batch is deleted stays. The delete asks again, in its own
// transaction, whether the note is still what the backup holds.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { notesCommand } from '@/cli/commands/notes.ts';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { notes, pointer, seedMany, seedNote, tablesHolding, world } from './_kit.ts';

/** The second writer runs at the line "backup checked": after the check, before the first delete. */
async function editAfterCheck(w: ReturnType<typeof world>, write: string, ...args: string[]) {
  const lines: string[] = [];
  w.takeBackup();
  const code = await notesCommand([...args, '--apply', '--backup', w.backup, '--confirm', 'default', '--data-dir', w.dir], {
    home: w.home, fail: (line) => lines.push(line),
    log: (line) => {
      lines.push(line);
      if (line !== 'backup checked') return;
      const server = new Database(w.dbPath);
      server.run(write);
      server.close();
    },
  });
  return { code, out: lines.join('\n') };
}

const EDITS = [
  ["its text", "UPDATE oracle_fts SET content = 'newer words' WHERE id = 'a'"],
  ["its original text", "UPDATE oracle_document_content SET content = 'newer words' WHERE id = 'a'"],
  ["its date", "UPDATE oracle_documents SET updated_at = 77 WHERE id = 'a'"],
  ["a field of its type", "UPDATE node_field SET value_text = 'red' WHERE node_id = 'a'"],
];

for (const [what, write] of EDITS) {
  test(`remove: a note with a change to ${what} stays, is counted, exit code 1`, async () => {
    const w = world((s) => { seedNote(s, 'a'); seedNote(s, 'b'); });
    const { code, out } = await editAfterCheck(w, write!, 'remove', '--space', 'default', 'a', 'b');
    expect(code).toBe(1);
    expect(out).toMatch(/changed during the run, left in place\) +space default +1\n/);
    w.use((s) => {
      expect(notes(s)).toEqual(['a']);
      expect(tablesHolding(s, 'a')).toContain('oracle_fts');
      expect([pointer(s, 'default', 'shared'), tablesHolding(s, 'b')]).toEqual([['a'], []]);
    });
  });
}

test('empty-space, several batches: the edited note keeps its text and its pointer lists', async () => {
  const w = world((s) => seedMany(s, 'n', 1200));
  const { code, out } = await editAfterCheck(w, "UPDATE oracle_fts SET content = 'newer words' WHERE id = 'n1100'", 'empty-space', '--space', 'default');
  expect(code).toBe(1);
  expect(out).toContain('changed during the run');
  w.use((s) => {
    expect(notes(s)).toEqual(['n1100']);
    expect(s.query('SELECT content FROM oracle_fts').values()).toEqual([['newer words']]);
    expect([pointer(s, 'default', 'shared'), pointer(s, 'default', 'own-n1100')]).toEqual([['n1100'], ['n1100']]);
    expect(pointer(s, 'default', 'own-n5')).toBeNull();
  });
});

test('a chosen copy that an earlier batch releases is still removed: the removal changed it, nobody else did', async () => {
  const w = world((s) => {
    seedMany(s, 'n', 600);
    s.query("UPDATE oracle_documents SET superseded_by = 'n0', superseded_at = 1, superseded_reason = ? WHERE id = 'n599'").run(DUP_REASON);
  });
  const done = await w.apply('empty-space', '--space', 'default');
  expect([done.code, done.err]).toEqual([0, '']);
  expect(w.use(notes)).toEqual([]);
});
