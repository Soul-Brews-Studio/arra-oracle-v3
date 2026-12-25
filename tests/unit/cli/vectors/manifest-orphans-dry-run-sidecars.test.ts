// #3388: `vectors manifest-orphans` without --apply leaves oracle.db and its -shm/-wal exactly as they were: none created when
// absent, bytes and mtimes unchanged when present (rows that live only in the WAL are still counted), and no temp dir left.
import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { privateDb, seedDoc, seedManifest } from '@tests/unit/scripts/private-kit.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-orphans-sc-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const snapshot = (dir: string) => fs.readdirSync(dir).sort().map((f) => {
  const p = path.join(dir, f);
  return `${f}:${createHash('sha256').update(fs.readFileSync(p)).digest('hex')}:${fs.statSync(p).mtimeMs}`;
});

async function run(data: string, tmp: string, ...flags: string[]) {
  const env = { ...process.env, ORACLE_DATA_DIR: data, TMPDIR: tmp } as Record<string, string | undefined>;
  for (const k of ['ORACLE_DB_PATH', 'DATABASE_URL', 'ORACLE_VECTOR_DB_PATH', 'ORACLE_VECTOR_IDENTITY_PATH']) env[k] = ''; // emptied, not deleted: a .env fills in what is missing
  const child = Bun.spawn([process.execPath, 'run', 'src/cli/index.ts', 'vectors', 'manifest-orphans', ...flags], { env, stdout: 'pipe', stderr: 'pipe' });
  const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  return { code: await child.exited, out, err };
}

function world(name: string) {
  const data = path.join(root, name); const tmp = path.join(root, `${name}-tmp`);
  fs.mkdirSync(data); fs.mkdirSync(tmp);
  const mem = privateDb();
  seedDoc(mem, 'd1', 'default'); seedDoc(mem, 'a1', 'acme');
  fs.writeFileSync(path.join(data, 'oracle.db'), mem.serialize());
  const live = new Database(path.join(data, 'oracle.db'));
  live.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
  return { data, tmp, live };
}

test('sidecars absent: a dry run creates none and changes nothing', async () => {
  const w = world('plain');
  w.live.close(); // checkpoint on close: no -shm, no -wal
  expect(fs.readdirSync(w.data)).toEqual(['oracle.db']);
  const before = snapshot(w.data);
  const r = await run(w.data, w.tmp);
  expect(r.code).toBe(0);
  expect(snapshot(w.data)).toEqual(before);
  expect(fs.readdirSync(w.tmp)).toEqual([]);
});

test('sidecars present with rows only in the WAL: the rows are counted, bytes and mtimes stay', async () => {
  const w = world('wal');
  seedManifest(w.live, 'bge-m3@acme', 'a1');
  const before = snapshot(w.data);
  expect(before.map((f) => f.split(':')[0])).toEqual(['oracle.db', 'oracle.db-shm', 'oracle.db-wal']);
  const r = await run(w.data, w.tmp);
  expect(r.code).toBe(0);
  expect(r.out).toContain('bge-m3: 1 row(s) under a "bge-m3@<space>" key');
  expect(snapshot(w.data)).toEqual(before);
  expect(fs.readdirSync(w.tmp)).toEqual([]);
  w.live.close();
});
