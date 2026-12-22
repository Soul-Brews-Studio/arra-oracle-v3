// #3456: a map file that cannot be removed is said, and the same command run again finishes the job.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { keepMap, notes, seedNote, world } from './_kit.ts';

for (const args of [['remove', '--space', 'blue', 'x'], ['empty-space', '--space', 'blue']]) {
  test(`${args[0]}: the second run removes the map file the first one could not`, async () => {
    const w = world((s) => { seedNote(s, 'x', 'blue'); seedNote(s, 'stays'); });
    const maps = [keepMap(w.dir, 'blue', ['x']), keepMap(w.dir, 'all', ['x', 'stays'])], other = keepMap(w.dir, 'default', ['stays', 'gone-before']);
    const folder = path.dirname(maps[0]!), there = () => [...maps, other].map((file) => fs.existsSync(file));
    fs.chmodSync(folder, 0o500);
    try {
      const first = await w.apply(...args);
      expect(first.code).toBe(1);
      expect(first.out).toContain('the notes are gone from the database, but a map file with their titles could not be removed (EACCES)');
      expect(first.out).toContain('run the same command again with a new backup');
      expect(first.out).toMatch(/left after the run:\n +map cache entries/);
      expect(w.audit().at(-1)).toMatchObject({ event: 'finished', result: 'some rows are left' });
      expect(w.use(notes)).toEqual(['stays']);
      const again = await w.apply(...args); // still not removable: never "nothing to do"
      expect([again.code, again.out.includes('nothing to do')]).toEqual([1, false]);
    } finally { fs.chmodSync(folder, 0o700); }
    expect(there()).toEqual([true, true, true]);
    expect((await w.run(...args)).out).toContain('map cache entries');
    const second = await w.apply(...args);
    expect(second.code).toBe(0);
    expect(there()).toEqual([false, false, true]);
    expect((await w.apply(...args)).out).toContain('nothing to do');
  });
}
