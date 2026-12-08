/**
 * No test may open the user's real database, by any door. 2026-12-08: a settings test re-opened ~/.arra-oracle-v2/oracle.db
 * in afterAll through resetDefaultDatabaseForTests(path), a door the ORACLE_DB_PATH guard never covered, and a branch's
 * migrations ran on the live index. The guard now sits in the storage backend every door goes through.
 * The real directory comes from the passwd entry, not $HOME, so a test with a fake HOME is not mistaken for it.
 */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase, resetDefaultDatabaseForTests } from '@/db/index.ts';
import { realProductionDataDir } from '@/db/production-db-guard.ts';
import { createStorageBackend } from '@/storage/registry.ts';

const live = path.join(realProductionDataDir(), 'oracle.db');
const REFUSED = /Refusing to open the production database/;

test('the guard runs under test, and the real data directory is the one under the passwd home', () => {
  expect(process.env.NODE_ENV).toBe('test');
  expect(realProductionDataDir()).toBe(path.join(os.userInfo().homedir, '.arra-oracle-v2'));
});

test('createStorageBackend refuses the live database', () => {
  expect(() => createStorageBackend({ dbPath: live })).toThrow(REFUSED);
  expect(() => createStorageBackend({ dbPath: path.join(realProductionDataDir(), 'tenants', 'x', 'oracle.db') })).toThrow(REFUSED);
});

test('createDatabase refuses it too', () => {
  expect(() => createDatabase(live)).toThrow(REFUSED);
});

test('resetDefaultDatabaseForTests refuses it: the door update-hardening.test.ts used in afterAll', () => {
  expect(() => resetDefaultDatabaseForTests(live)).toThrow(REFUSED);
  resetDefaultDatabaseForTests(':memory:'); // leave the default connection usable for the next file
});

test('a temp database still opens, and so does a fake HOME with the same folder name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-guard-doors-'));
  try {
    for (const file of [path.join(dir, 'oracle.db'), path.join(dir, '.arra-oracle-v2', 'oracle.db')]) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const backend = createStorageBackend({ dbPath: file });
      expect(backend.sqlite.query('select 1 as one').get()).toEqual({ one: 1 });
      backend.close();
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
