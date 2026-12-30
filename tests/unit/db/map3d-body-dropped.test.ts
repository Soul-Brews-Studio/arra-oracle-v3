// The kept body of the globe names every note it was built from. When notes leave the index the kept files are dropped,
// and a server that still has the body in memory builds a new one.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, seed } from '@tests/_support/note-writers-kit.ts';
import { map3dBody } from '@/db/cached-inventory.ts';
import { dropMap3dDisk, map3dDiskPath, map3dKept } from '@/db/map3d-disk.ts';

test('a dropped body is not served again', async () => {
  seed({ id: 'learning_rowanword', sourceFile: 'ψ/memory/learnings/rowanword.md', createdBy: 'indexer' });
  const file = dbMod.sqlite.filename;
  expect(await map3dBody('default')).toContain('rowanword');
  for (let i = 0; i < 100 && !map3dKept(file, 'default'); i++) await Bun.sleep(20);
  expect(map3dKept(file, 'default')).toBe(true);
  await Bun.sleep(20);
  dbMod.sqlite.exec("DELETE FROM oracle_documents WHERE id = 'learning_rowanword'");
  expect(await map3dBody('default')).toContain('rowanword'); // kept 30 minutes
  dropMap3dDisk(file);
  expect(await map3dBody('default')).not.toContain('rowanword');
});

test('a body on disk only is gone after the drop, another database\'s stays', () => {
  const file = dbMod.sqlite.filename;
  fs.mkdirSync(map3dDiskPath(file, 'x').replace(/[^/]*$/, ''), { recursive: true });
  fs.writeFileSync(map3dDiskPath(file, 'x'), '{"documents":[]}');
  fs.writeFileSync(map3dDiskPath(`${file}2`, 'x'), '{"documents":[]}');
  const older = (db: string) => path.join(path.dirname(file), '.cache', `map3d.${path.basename(db)}.x.json`); // as builds before this one named it
  for (const db of [file, `${file}2`]) fs.writeFileSync(older(db), '{"documents":[]}');
  dropMap3dDisk(file);
  expect([fs.existsSync(older(file)), fs.existsSync(older(`${file}2`))]).toEqual([false, true]);
  expect(map3dKept(file, 'x')).toBe(false);
  expect(map3dKept(`${file}2`, 'x')).toBe(true);
});
