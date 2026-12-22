// #3456: the 3D map names every note, so a removal drops the kept map of that space (file and memory) and the next request
// builds one without the note. Removals here go through the route, the helper, and another process.
import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = tempDir('map3d-removal-');
const dbPath = path.join(root, 'oracle.db');
let dbMod: typeof import('@/db/index.ts');
let disk: typeof import('@/db/map3d-disk.ts');
let map: typeof import('@/db/cached-inventory.ts');
let helper: typeof import('@/indexer/remove-documents.ts');
let stale: typeof import('@/db/map3d-stale.ts');
let n = 0, a = '', b = '';

beforeAll(async () => {
  process.env.ORACLE_DATA_DIR = root; process.env.ORACLE_DB_PATH = dbPath;
  dbMod = await import('@/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(dbPath);
  [disk, map, helper, stale] = await Promise.all([import('@/db/map3d-disk.ts'), import('@/db/cached-inventory.ts'), import('@/indexer/remove-documents.ts'), import('@/db/map3d-stale.ts')]);
});
afterAll(() => {
  dbMod.closeDb();
  if (saved.dir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.dir;
  if (saved.db === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = saved.db;
});

const file = () => disk.map3dDiskPath(dbPath, 'default');
const ids = async () => (JSON.parse(await map.map3dBody('default')) as { documents: Array<{ id: string }> }).documents.map((note) => note.id);
const until = async (ok: () => boolean) => { for (let i = 0; i < 150 && !ok(); i++) await Bun.sleep(20); expect(ok()).toBe(true); };
const conn = () => ({ sqlite: dbMod.sqlite, db: dbMod.db });

beforeEach(async () => {
  a = `a${++n}`; b = `b${n}`;
  for (const id of [a, b]) {
    dbMod.db.insert(dbMod.oracleDocuments).values({ id, tenantId: 'default', type: 'learning', sourceFile: `ψ/memory/learnings/${id}.md`, concepts: '[]', createdAt: n, updatedAt: n, indexedAt: n }).run();
    dbMod.sqlite.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, 'made up', '')").run(id);
  }
  stale.map3dStale(dbMod.sqlite, ['default']); // new notes do not drop the map; start each test from a fresh one
  expect(await ids()).toContain(a);
  await until(() => fs.existsSync(file()));
  await Bun.sleep(5);
});

test('a kept map is readable by its owner only, also when an old one was not', async () => {
  expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
  fs.chmodSync(file(), 0o644);
  fs.writeFileSync(`${file()}.tmp`, 'left over', { mode: 0o644 });
  fs.chmodSync(`${file()}.tmp`, 0o644);
  expect(await disk.writeMap3dDisk(dbPath, 'default', '{"documents":[]}')).toBe(true);
  expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
});

test('removeDocuments: the file is gone, memory does not bring it back, the next request builds without the note', async () => {
  helper.removeDocuments(conn(), [a]);
  expect(fs.existsSync(file())).toBe(false);
  await Bun.sleep(100);
  expect(fs.existsSync(file())).toBe(false);
  const now = await ids();
  expect([now.includes(a), now.includes(b)]).toEqual([false, true]);
  await until(() => fs.existsSync(file()));
  expect(fs.readFileSync(file(), 'utf8')).not.toContain(`"${a}"`);
});

test('the soft delete of a learning drops the map too', async () => {
  const { softDeleteLearning } = await import('@/routes/learn/crud.ts');
  expect(softDeleteLearning(a).status).toBe(200);
  expect(fs.existsSync(file())).toBe(false);
  expect(await ids()).not.toContain(a);
});

test('another process removed notes: it took the file, so the copy in memory is not served', async () => {
  const script = `const { createDatabase } = await import('@/db/index.ts'); const { removeDocuments } = await import('@/indexer/remove-documents.ts');
    const c = createDatabase(${JSON.stringify(dbPath)}); removeDocuments(c, [${JSON.stringify(a)}]); c.storage.close();`;
  const ran = Bun.spawnSync([process.execPath, '-e', script], { cwd: path.resolve(import.meta.dir, '../../..'), env: process.env });
  expect(ran.exitCode).toBe(0);
  expect(fs.existsSync(file())).toBe(false);
  expect(await ids()).not.toContain(a);
});

test('a build that was running while the note went keeps nothing', async () => {
  stale.map3dStale(dbMod.sqlite, ['default']);
  const running = map.map3dBody('default');
  helper.removeDocuments(conn(), [a]);
  await running;
  await Bun.sleep(100);
  expect(fs.existsSync(file())).toBe(false);
  expect(await disk.writeMap3dDisk(dbPath, 'default', '{"documents":[]}', () => false)).toBe(false);
  expect([fs.existsSync(file()), fs.existsSync(`${file()}.tmp`)]).toEqual([false, false]);
});

test('inside an outer transaction the map goes only after the commit', async () => {
  let during = false;
  dbMod.sqlite.transaction(() => { helper.removeDocuments(conn(), [a]); during = fs.existsSync(file()); })();
  expect(during).toBe(true);
  await Promise.resolve();
  expect(fs.existsSync(file())).toBe(false);
});

test('a map that cannot be dropped does not fail the removal, and the log names no note', () => {
  fs.rmSync(file());
  fs.mkdirSync(file()); // rm of a directory fails
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    helper.removeDocuments(conn(), [a]);
    expect(dbMod.sqlite.query('SELECT 1 FROM oracle_documents WHERE id = ?').get(a)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('[map3d]');
    expect(String(warn.mock.calls[0]![0])).not.toContain(a);
  } finally { warn.mockRestore(); fs.rmdirSync(file()); }
});
