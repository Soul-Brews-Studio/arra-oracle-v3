import { expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';

// #2856: /api/settings and `oracle-vault status` must agree about a broken vault_repo.
const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-vault-same-'));
process.env.ORACLE_DATA_DIR = tempData;
process.env.ORACLE_DB_PATH = path.join(tempData, 'oracle.db');

const dbModule = await import('../../../src/db/index.ts');
dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { createTenantFetch } = await import('../../../src/middleware/tenant.ts');
const { settingsRoutes } = await import('../../../src/routes/settings/index.ts');
const { vaultStatus } = await import('../../../src/vault/handler.ts');

dbModule.setSetting('vault_repo', 'no-such-vault-repo-2856');
dbModule.setSetting('vault_enabled', 'false');

test('settings and vault status both say misconfigured, with the repo and the reason', async () => {
  const res = await createTenantFetch((r) => settingsRoutes.handle(r))(new Request('http://local/api/settings'));
  const body = await res.json() as Record<string, unknown>;
  const status = vaultStatus('/tmp');
  expect(body.vaultState).toBe('misconfigured');
  expect(status.state).toBe('misconfigured');
  expect(status.repo).toBe('no-such-vault-repo-2856');
  expect(body.vaultRepo).toBe(status.repo);
  expect(body.vaultPath ?? null).toBe(status.vaultPath);
  expect(String(body.vaultError)).toBe(status.error);
});
