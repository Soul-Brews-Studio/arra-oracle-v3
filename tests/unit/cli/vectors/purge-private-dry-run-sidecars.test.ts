// #3388: a dry run leaves oracle.db and its -shm/-wal exactly as they were (immutable open, or a copy when the WAL has
// rows), reports the manifest rows of a model it skipped, and removes its own arra-purge-dry-* temp dir.
import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { privateDb, seedDoc, seedManifest } from '@tests/unit/scripts/private-kit.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-purge-sc-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const snapshot = (dir: string) => fs.readdirSync(dir).sort().map((f) => `${f}:${createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')}`);

async function dryRun(data: string, tmp: string) {
  const env = { ...process.env, ORACLE_DATA_DIR: data, ORACLE_PRIVATE_SPACES: 'relic', TMPDIR: tmp } as Record<string, string | undefined>;
  for (const k of ['ORACLE_DB_PATH', 'DATABASE_URL', 'ORACLE_VECTOR_DB_PATH', 'ORACLE_VECTOR_IDENTITY_PATH']) env[k] = ''; // emptied, not deleted: a .env fills in what is missing
  const child = Bun.spawn([process.execPath, 'run', 'src/cli/index.ts', 'vectors', 'purge-private'], { env, stdout: 'pipe', stderr: 'pipe' });
  const out = await new Response(child.stdout).text();
  return { code: await child.exited, out };
}

function world(name: string, walRows: boolean) {
  const data = path.join(root, name); const tmp = path.join(root, `${name}-tmp`);
  fs.mkdirSync(data); fs.mkdirSync(tmp);
  const mem = privateDb();
  seedDoc(mem, 'd1', 'default'); seedDoc(mem, 'r1', 'relic');
  fs.writeFileSync(path.join(data, 'oracle.db'), mem.serialize());
  const live = new Database(path.join(data, 'oracle.db'));
  live.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
  if (walRows) seedManifest(live, 'bge-m3', 'r1');
  return { data, tmp, live };
}

test('a dry run over a checkpointed WAL database changes no file and leaves no temp dir', async () => {
  const w = world('plain', false);
  w.live.close(); // checkpoint on close: no -wal content
  const before = snapshot(w.data);
  const r = await dryRun(w.data, w.tmp);
  expect(r.code).toBe(0);
  expect(snapshot(w.data)).toEqual(before);
  expect(fs.readdirSync(w.tmp)).toEqual([]);
});

test('a dry run with rows only in the WAL reads them, leaves the files alone, and reports a skipped model manifest rows', async () => {
  const w = world('wal', true);
  const before = snapshot(w.data);
  expect(before.some((f) => f.startsWith('oracle.db-wal') && !f.includes(createHash('sha256').update('').digest('hex')))).toBe(true);
  const r = await dryRun(w.data, w.tmp);
  expect(r.code).toBe(0);
  expect(r.out).toContain('bge-m3: no store yet, skipped');
  expect(r.out).toContain('manifest still has 1 row(s)');
  expect(snapshot(w.data)).toEqual(before);
  expect(fs.readdirSync(w.tmp)).toEqual([]);
  w.live.close();
});
