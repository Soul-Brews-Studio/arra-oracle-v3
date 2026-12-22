// #3456: without --apply no file of the data dir changes, not even a side file, also while a server has the database open.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { keepMap, rawDelete, seedNote, world } from './_kit.ts';

const COMMANDS = [['clean'], ['empty-space', '--space', 'default'], ['remove', '--space', 'default', 'a'], ['strip-snippets'], ['reclaim']];

for (const open of [false, true]) {
  test(`every command, database ${open ? 'open elsewhere' : 'closed'}`, async () => {
    const w = world((s) => { seedNote(s, 'a'); seedNote(s, 'gone'); rawDelete(s, 'gone'); });
    keepMap(w.dir, 'default', ['a', 'gone']);
    const server = open ? new Database(w.dbPath) : null;
    server?.run("INSERT INTO search_log (query, created_at, results) VALUES ('q', 1, '[{\"id\":\"a\",\"snippet\":\"words\"}]')");
    const before = w.files();
    for (const args of COMMANDS) {
      const { code, out } = await w.run(...args);
      expect({ args, code }).toEqual({ args, code: 0 });
      expect(out).toContain('dry run: nothing changed');
      if (args.length === 1) expect(out).toMatch(/with \d+ free page\(s\), [\d.]+ MB; free pages can hold removed text until "notes reclaim"/);
    }
    expect(w.files()).toEqual(before);
    expect(w.audit()).toEqual([]);
    server?.close();
  });
}
