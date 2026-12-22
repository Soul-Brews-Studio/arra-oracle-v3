// oracle_read (and GET /api/read, host.documents.read) never serve a data-dir state file: one test per name, no tenant and a named tenant,
// by file= and by an id whose row points at it. The repo root is the data dir (the production layout).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { plantSecrets, SECRET, SECRET_NAMES } from '@tests/_support/secret-names.ts';
import { ctx, dbMod, setup, teardown } from './_read-confine-kit.ts';

beforeEach(async () => {
  await setup();
  const data = process.env.ORACLE_DATA_DIR!;
  fs.mkdirSync(path.join(data, 'ψ/memory'), { recursive: true });
  plantSecrets(data);
  (ctx as any).repoRoot = data;
});
afterEach(teardown);

for (const [label, tenant] of [['no tenant', null], ['named tenant', 'cedar']] as const) {
  test.each(SECRET_NAMES)(`${label}: file=%s is refused`, async (rel) => {
    for (const f of [rel, path.join(process.env.ORACLE_DATA_DIR!, rel)]) {
      const r = await (tenant ? runWithTenant(tenant, () => handleRead(ctx, { file: f })) : handleRead(ctx, { file: f }));
      expect([f, r.isError]).toEqual([f, true]);
      expect((r.content[0] as any).text).not.toContain(SECRET);
    }
  });
}

test.each(SECRET_NAMES)('id= whose row names %s does not serve it', async (rel) => {
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id: 'bad-1', type: 'learning', sourceFile: rel, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: 'default' }).run();
  const r = await handleRead(ctx, { id: 'bad-1' });
  expect(r.isError).toBe(true);
  expect((r.content[0] as any).text).not.toContain(SECRET);
});
