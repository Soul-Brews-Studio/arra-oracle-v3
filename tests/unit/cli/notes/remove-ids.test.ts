// #3456: `notes remove` takes the listed notes of the named space.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { notes, pointer, seedNote, tablesHolding, world } from './_kit.ts';

const three = () => world((s) => { for (const id of ['a', 'b', 'c']) seedNote(s, id); seedNote(s, 'z', 'blue'); });

test('ids from arguments and from a file; an id with no note is counted', async () => {
  const w = three();
  const file = path.join(w.root, 'ids.txt');
  fs.writeFileSync(file, 'b\r\n\n  no-such-note \nb\n');
  const { code, out } = await w.apply('remove', '--space', 'default', 'a', '--ids-file', file);
  expect(code).toBe(0);
  expect(out).toContain('1 of these ids have no note');
  expect(out).not.toContain('no-such-note');
  w.use((s) => {
    expect(notes(s)).toEqual(['c', 'z']);
    expect([tablesHolding(s, 'a'), tablesHolding(s, 'b'), pointer(s, 'default', 'shared')]).toEqual([[], [], ['c']]);
  });
});

test('one id of another space refuses the whole list', async () => {
  const w = three();
  const { code, err } = await w.apply('remove', '--space', 'default', 'a', 'z');
  expect(code).toBe(1);
  expect(err).toContain('1 of these notes are in another space');
  expect(w.use(notes)).toEqual(['a', 'b', 'c', 'z']);
});

test('a marked copy of a removed note goes live again, a note replaced by hand does not, and the output says both', async () => {
  const w = world((s) => {
    for (const id of ['first', 'copy', 'older']) seedNote(s, id);
    const mark = s.query("UPDATE oracle_documents SET superseded_by = 'first', superseded_at = 1, superseded_reason = ? WHERE id = ?");
    mark.run(DUP_REASON, 'copy'); mark.run('by hand', 'older');
  });
  const { out } = await w.apply('remove', '--space', 'default', 'first');
  expect(out).toContain('1 note(s) marked as copies of these go live again');
  expect(out).toContain('1 older note(s) replaced by these stay marked');
  expect(out).toContain('a vector run is needed');
  expect(w.use((s) => s.query('SELECT id FROM oracle_documents WHERE superseded_by IS NULL').values())).toEqual([['copy']]);
});
