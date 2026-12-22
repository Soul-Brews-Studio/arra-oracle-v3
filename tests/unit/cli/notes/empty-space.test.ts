// #3456: `notes empty-space` takes every note of the named space, and nothing of another space.
import { expect, test } from 'bun:test';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { learned, notes, pointer, previews, seedMany, seedNote, tablesHolding, world } from './_kit.ts';

test('the space is empty, the other space is as it was', async () => {
  const w = world((s) => { seedMany(s, 'b', 1200, 'blue'); seedNote(s, 'old-case', 'Blue'); seedNote(s, 'mine'); learned(s, 'b1', 'blue'); learned(s, 'mine'); });
  const kept = w.use((s) => tablesHolding(s, 'mine'));
  const done = await w.apply('empty-space', '--space', 'blue');
  expect({ code: done.code, err: done.err }).toEqual({ code: 0, err: '' });
  expect(done.out).toContain('space "blue": 1201 note(s)');
  w.use((s) => {
    expect(notes(s)).toEqual(['mine']);
    expect([tablesHolding(s, 'b0'), tablesHolding(s, 'b1199'), tablesHolding(s, 'old-case')]).toEqual([[], [], []]);
    expect(tablesHolding(s, 'mine')).toEqual(kept);
    expect(pointer(s, 'default', 'shared')).toEqual(['mine']);
    expect((s.query("SELECT COUNT(*) AS n FROM oracle_pointer_index WHERE tenant_id != 'default'").get() as { n: number }).n).toBe(0);
    expect(previews(s)).toEqual(['b1:false', 'mine:true']);
  });
});

test('no space given, or one nobody has: refused; the default space only by its name', async () => {
  const w = world((s) => { seedNote(s, 'mine'); seedNote(s, 'theirs', 'blue'); });
  expect((await w.run('empty-space')).err).toContain('needs --space');
  expect((await w.run('empty-space', '--space', 'green')).err).toContain('no space "green"');
  expect((await w.apply('empty-space', '--space', 'default')).code).toBe(0);
  expect(w.use(notes)).toEqual(['theirs']);
});

test('a copy in another space of a removed note goes live again, and the output says so', async () => {
  const w = world((s) => {
    seedNote(s, 'first', 'blue'); seedNote(s, 'copy'); seedNote(s, 'older');
    s.query('UPDATE oracle_documents SET superseded_by = ?, superseded_at = 1, superseded_reason = ? WHERE id = ?').run('first', DUP_REASON, 'copy');
    s.run("UPDATE oracle_documents SET superseded_by = 'first', superseded_at = 1, superseded_reason = 'by hand' WHERE id = 'older'");
  });
  const { out } = await w.apply('empty-space', '--space', 'blue');
  expect(out).toContain('1 note(s) marked as copies of these go live again');
  expect(out).toContain('1 older note(s) replaced by these stay marked');
  expect(out).toContain('a vector run is needed');
  expect(w.use((s) => s.query('SELECT id FROM oracle_documents WHERE superseded_by IS NULL').values())).toEqual([['copy']]);
});
