// #3388: a dry run that fails before the purge itself still removes its arra-purge-dry-* dir, which can hold a full
// copy of oracle.db (private-space text) when the -wal has content.
import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { privateDb, seedDoc } from '@tests/unit/scripts/private-kit.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-purge-cl-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

async function dryRun(data: string, tmp: string) {
  const env = { ...process.env, ORACLE_DATA_DIR: data, ORACLE_PRIVATE_SPACES: 'relic', TMPDIR: tmp } as Record<string, string | undefined>;
  for (const k of ['ORACLE_DB_PATH', 'DATABASE_URL', 'ORACLE_VECTOR_DB_PATH', 'ORACLE_VECTOR_IDENTITY_PATH']) env[k] = ''; // emptied, not deleted: a .env fills in what is missing
  const child = Bun.spawn([process.execPath, 'run', 'src/cli/index.ts', 'vectors', 'purge-private'], { env, stdout: 'pipe', stderr: 'pipe' });
  const out = await new Response(child.stdout).text() + await new Response(child.stderr).text();
  return { code: await child.exited, out };
}

function world(name: string) {
  const data = path.join(root, name); const tmp = path.join(root, `${name}-tmp`);
  fs.mkdirSync(data); fs.mkdirSync(tmp);
  return { data, tmp };
}

test('a database without a manifest table: the dry run still succeeds and leaves TMPDIR empty', async () => {
  const w = world('nomanifest');
  const mem = privateDb();
  seedDoc(mem, 'r1', 'relic');
  mem.exec('DROP TABLE vector_index_manifest');
  fs.writeFileSync(path.join(w.data, 'oracle.db'), mem.serialize());
  const live = new Database(path.join(w.data, 'oracle.db'));
  live.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE touch (x)'); // keeps the -wal non-empty
  const r = await dryRun(w.data, w.tmp);
  live.close();
  expect(r.out).not.toContain('no such table');
  expect(r.code).toBe(0);
  expect(fs.readdirSync(w.tmp)).toEqual([]);
});

test('a dry run that throws while opening the copy leaves TMPDIR empty', async () => {
  const w = world('broken');
  fs.writeFileSync(path.join(w.data, 'oracle.db'), 'this is not a database'.repeat(200));
  fs.writeFileSync(path.join(w.data, 'oracle.db-wal'), 'x'.repeat(4096));
  const r = await dryRun(w.data, w.tmp);
  expect(r.code).not.toBe(0);
  expect(fs.readdirSync(w.tmp)).toEqual([]);
});
