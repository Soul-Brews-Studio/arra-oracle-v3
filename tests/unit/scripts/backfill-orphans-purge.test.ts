// scripts/backfill-orphans.ts --fix --purge-unrecoverable (#3456): a note it cannot recover goes with all its rows.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { EVERY_TABLE, open, seedNote, tablesHolding } from '@tests/unit/indexer/remove-documents/_kit.ts';

test('the purge leaves no row of an unrecoverable note', () => {
  const home = tempDir('arra-backfill-');
  const repo = path.join(home, 'repo');
  fs.mkdirSync(path.join(repo, 'ψ/memory/learnings'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'ψ/memory/learnings/kept.md'), '# kept\n');
  const dbPath = path.join(home, 'data', 'oracle.db');
  let conn = open(dbPath);
  seedNote(conn.sqlite, 'kept');
  seedNote(conn.sqlite, 'lost');
  conn.sqlite.query("DELETE FROM oracle_fts WHERE id = 'lost'").run(); // no text left to write a file from
  conn.storage.close();

  const run = Bun.spawnSync([process.execPath, 'scripts/backfill-orphans.ts', '--fix', '--purge-unrecoverable'], {
    cwd: path.resolve(import.meta.dir, '../../..'),
    env: { HOME: home, PATH: '/usr/bin:/bin', TMPDIR: tmpdir(), NODE_ENV: 'test', ORACLE_DATA_DIR: path.join(home, 'data'), ORACLE_DB_PATH: dbPath, ORACLE_REPO_ROOT: repo },
  });
  expect({ code: run.exitCode, out: run.stdout.toString() + (run.exitCode ? run.stderr.toString().slice(-900) : '') }).toMatchObject({ code: 0, out: expect.stringContaining('"purged": 1') });

  conn = open(dbPath);
  expect(tablesHolding(conn.sqlite, 'lost')).toEqual([]);
  expect(tablesHolding(conn.sqlite, 'kept')).toEqual(EVERY_TABLE);
  conn.storage.close();
});
