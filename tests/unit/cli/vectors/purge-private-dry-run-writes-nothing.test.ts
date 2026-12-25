// #3383: `vectors purge-private` without --apply leaves the data dir byte-for-byte as it was: no new vectors.db,
// no lancedb dir, no embedder-identity file, and oracle.db unchanged.
import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { privateDb, seedDoc, seedManifest } from '@tests/unit/scripts/private-kit.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-purge-dry-dir-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const db = privateDb();
seedDoc(db, 'd1', 'default'); seedDoc(db, 'r1', 'relic'); seedManifest(db, 'bge-m3', 'r1');
fs.writeFileSync(path.join(dir, 'oracle.db'), db.serialize());

const snapshot = () => fs.readdirSync(dir, { recursive: true }).map(String).sort()
  .map((f) => { const p = path.join(dir, f); return fs.statSync(p).isFile() ? `${f}:${createHash('sha256').update(fs.readFileSync(p)).digest('hex')}` : f; });

test('a dry run against a data dir with no vector store writes nothing', async () => {
  const before = snapshot();
  const env = { ...process.env, ORACLE_DATA_DIR: dir, ORACLE_PRIVATE_SPACES: 'relic' };
  for (const k of ['ORACLE_DB_PATH', 'DATABASE_URL', 'ORACLE_VECTOR_DB_PATH', 'ORACLE_VECTOR_IDENTITY_PATH']) env[k] = ''; // emptied, not deleted: a .env fills in what is missing
  const child = Bun.spawn([process.execPath, 'run', 'src/cli/index.ts', 'vectors', 'purge-private'], { env, stdout: 'pipe', stderr: 'pipe' });
  const out = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  expect(out).toContain('no store yet, skipped');
  expect(snapshot()).toEqual(before);
});
