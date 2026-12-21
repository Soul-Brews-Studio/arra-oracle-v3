// Builds the path string only; the real ~/.arra-oracle-v3 is never created or opened.
import { expect, test } from 'bun:test';
import os from 'node:os';
import path from 'node:path';
import { assertNotProductionDb } from '@/db/production-db-guard.ts';

test('a path under the real-home v3 dir is refused under test', () => {
  const v3 = path.join(os.userInfo().homedir, '.arra-oracle-v3', 'oracle.db');
  expect(() => assertNotProductionDb(v3, '/tmp/not-the-real-one')).toThrow(/Refusing to open the production database/);
});

test('a path under the real-home v2 dir is still refused', () => {
  const v2 = path.join(os.userInfo().homedir, '.arra-oracle-v2', 'oracle.db');
  expect(() => assertNotProductionDb(v2, '/tmp/not-the-real-one')).toThrow(/Refusing/);
});

test('a temp path is allowed', () => {
  expect(assertNotProductionDb('/tmp/x/oracle.db', '/tmp/not-the-real-one')).toBe('/tmp/x/oracle.db');
});
