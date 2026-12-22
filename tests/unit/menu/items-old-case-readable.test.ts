// Menu items an earlier build stored under another case of the space id stay the space's own (#3388).
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-menu-case-'));
process.env.ORACLE_DATA_DIR = tmp;
process.env.ORACLE_DB_PATH = path.join(tmp, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { menuOwnedWhere } = await import('@/menu/tenant.ts');
afterAll(() => { dbMod.closeDb(); dbMod.resetDefaultDatabaseForTests(':memory:'); fs.rmSync(tmp, { recursive: true, force: true }); });

const now = new Date();
const item = (pathName: string, tenantId: string) => dbMod.db.insert(dbMod.menuItems)
  .values({ path: pathName, label: pathName, groupKey: 'main', tenantId, source: 'custom', createdAt: now, updatedAt: now } as never).run();
const owned = (tenant: string) => runWithTenant(tenant, () => dbMod.db.select({ path: dbMod.menuItems.path }).from(dbMod.menuItems).where(menuOwnedWhere()).all().map((row) => row.path).sort());

test('blue owns the item stored as Blue; cedar does not', () => {
  item('/old-case', 'Blue');
  item('/new-case', 'blue');
  item('/cedar-only', 'cedar');
  dbMod.forgetSpaceSpellingsForTests?.();
  expect(owned('blue')).toEqual(['/new-case', '/old-case']);
  expect(owned('BLUE')).toEqual(['/new-case', '/old-case']);
  expect(owned('cedar')).toEqual(['/cedar-only']);
});
