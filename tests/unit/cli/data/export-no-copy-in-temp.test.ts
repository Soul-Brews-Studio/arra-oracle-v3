// #3456: the working copy of a database whose server stopped cleanly is made in the export folder, never in the temp directory,
// where a stopped export would leave a full copy of the notes that nobody looks for.
import { Database } from 'bun:sqlite';
import { expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { sandbox } from './fixture.ts';

test('every copy the export makes is below the export folder, and only the result stays', () => {
  const { src, out } = sandbox('no-temp-copy');
  fs.mkdirSync(src, { recursive: true });
  const file = path.join(src, 'oracle.db'), db = new Database(file);
  db.run('PRAGMA journal_mode = WAL');
  db.run('CREATE TABLE notes (id INTEGER PRIMARY KEY)');
  db.run('PRAGMA wal_checkpoint(TRUNCATE)');
  db.close();
  for (const side of ['-wal', '-shm']) fs.rmSync(file + side, { force: true });
  const copy = spyOn(fs, 'copyFileSync');
  try {
    runExport({ outDir: out, from: src });
    const made = copy.mock.calls.filter(([from]) => from === file).map(([, to]) => String(to));
    expect(made.length).toBe(1);
    expect(made[0]!.startsWith(out + path.sep)).toBe(true);
  } finally { copy.mockRestore(); }
  expect(fs.readdirSync(out).sort()).toEqual(['manifest.json', 'oracle.db']);
});
