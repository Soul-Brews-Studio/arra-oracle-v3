import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { sandbox } from './fixture.ts';

test('a WAL database with no -wal/-shm (cleanly stopped server) exports, and the source is untouched', () => {
  const { src, out } = sandbox('wal-clean');
  fs.mkdirSync(src, { recursive: true });
  const file = path.join(src, 'oracle.db');
  const db = new Database(file);
  db.run('PRAGMA journal_mode = WAL');
  db.run('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)');
  db.run("INSERT INTO notes (body) VALUES ('a')");
  db.run('PRAGMA wal_checkpoint(TRUNCATE)');
  db.close();
  for (const s of ['-wal', '-shm']) fs.rmSync(file + s, { force: true });
  const before = fs.readdirSync(src).sort();
  const r = runExport({ outDir: out, from: src });
  expect(r.manifest!.files.find((f) => f.path === 'oracle.db')!.rows).toEqual({ notes: 1 });
  expect(fs.readdirSync(src).sort()).toEqual(before);
});
