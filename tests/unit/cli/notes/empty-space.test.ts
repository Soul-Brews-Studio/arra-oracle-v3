// #3456: `notes empty-space` takes every note of the named space, and nothing of another space.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { learned, notes, pointer, previews, seedMany, seedNote, tablesHolding, world } from './_kit.ts';

test('the space is empty; the other space, and another spelling of the id, are as they were', async () => {
  const w = world((s) => { seedMany(s, 'b', 1200, 'blue'); seedNote(s, 'old-case', 'Blue'); seedNote(s, 'mine'); learned(s, 'b1', 'blue'); learned(s, 'mine'); });
  const kept = w.use((s) => tablesHolding(s, 'mine'));
  const done = await w.apply('empty-space', '--space', 'blue');
  expect({ code: done.code, err: done.err }).toEqual({ code: 0, err: '' });
  expect(done.out).toContain('space "blue": 1200 note(s)');
  expect(done.out).toContain('space "Blue" is another spelling and holds 1 note(s); it is not touched');
  w.use((s) => {
    expect(notes(s)).toEqual(['mine', 'old-case']);
    expect([tablesHolding(s, 'b0'), tablesHolding(s, 'b1199')]).toEqual([[], []]);
    expect(tablesHolding(s, 'old-case')).toContain('oracle_entity_links');
    expect(tablesHolding(s, 'mine')).toEqual(kept);
    expect(pointer(s, 'default', 'shared')).toEqual(['mine']);
    expect((s.query("SELECT COUNT(*) AS n FROM oracle_pointer_index WHERE tenant_id = 'blue'").get() as { n: number }).n).toBe(0);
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

test('--apply needs the exact id typed again; refused before the backup is opened', async () => {
  const w = world((s) => { seedNote(s, 'a', 'blue'); seedNote(s, 'b'); });
  for (const command of [['empty-space'], ['remove', 'a']]) {
    for (const confirm of [[], ['--confirm', 'Blue'], ['--confirm', 'default']]) {
      const { code, err } = await w.run(...command, '--space', 'blue', '--apply', '--backup', '/no/such/backup', ...confirm);
      expect({ code, said: err.includes('--confirm with the same space id'), opened: err.includes('backup not found') }).toEqual({ code: 1, said: true, opened: false });
    }
  }
  expect((await w.run('empty-space', '--space', 'BLUE')).err).toContain('no space "BLUE"');
  expect(w.use(notes)).toEqual(['a', 'b']);
});

test('the dry run tells how many notes still have their file, or that it cannot', async () => {
  const w = world((s) => { for (const id of ['kept', 'lost']) seedNote(s, id); });
  const unknown = (await w.run('empty-space', '--space', 'default')).out;
  expect(unknown).toContain('source files: cannot be told');
  expect(unknown).toContain('comes back with the next index run');
  const vault = path.join(w.root, 'vault');
  fs.mkdirSync(path.join(vault, 'ψ/memory/learnings'), { recursive: true });
  fs.writeFileSync(path.join(vault, 'ψ/memory/learnings/kept.md'), 'made up');
  w.use((s) => s.query('UPDATE indexing_status SET repo_root = ? WHERE id = 1').run(vault));
  expect((await w.run('empty-space', '--space', 'default')).out).toContain('at least 1 of 2 note(s) still have their file');
});
