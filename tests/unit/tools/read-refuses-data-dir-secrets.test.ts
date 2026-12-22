// oracle_read (and GET /api/read, host.documents.read) never serve the data dir's own state files, even when the repo root
// is the data dir (the production layout), by file= or by an id whose row points at one.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, dbMod, root, setup, teardown } from './_read-confine-kit.ts';

const SECRET = 'STATE-FILE-CONTENT-DO-NOT-SERVE';
const txt = (r: any) => r.content[0].text as string;
let data = '';
const put = (rel: string) => { fs.mkdirSync(path.dirname(path.join(data, rel)), { recursive: true }); fs.writeFileSync(path.join(data, rel), SECRET); };

beforeEach(async () => {
  await setup();
  data = process.env.ORACLE_DATA_DIR!;
  fs.mkdirSync(path.join(data, 'ψ/memory'), { recursive: true });
  for (const rel of ['mcp-http-token', 'serve.sh', 'oracle.db.export-2026-12-21.json', 'tenants/cedar/custom-menu.json', 'plugins/p/plugin.json', 'backups/oracle.db.bak']) put(rel);
  fs.symlinkSync(path.join(data, 'mcp-http-token'), path.join(data, 'ψ/memory/innocent.md'));
  (ctx as any).repoRoot = data;
});
afterEach(teardown);

const FILES = ['mcp-http-token', 'oracle.db', 'serve.sh', 'oracle.db.export-2026-12-21.json', 'tenants/cedar/custom-menu.json', 'plugins/p/plugin.json', 'backups/oracle.db.bak', 'ψ/memory/innocent.md'];

for (const [label, tenant] of [['no tenant', null], ['named tenant', 'cedar']] as const) {
  test(`${label}: oracle_read file= refuses data-dir state files and a ψ symlink to one`, async () => {
    for (const f of FILES) {
      const r = await (tenant ? runWithTenant(tenant, () => handleRead(ctx, { file: f })) : handleRead(ctx, { file: f }));
      expect([f, r.isError]).toEqual([f, true]);
      expect(txt(r)).not.toContain(SECRET);
    }
  });
}

test('an id whose row names a state file does not serve it', async () => {
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id: 'bad-1', type: 'learning', sourceFile: 'mcp-http-token', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: 'default' }).run();
  const r = await handleRead(ctx, { id: 'bad-1' });
  expect(r.isError).toBe(true);
  expect(txt(r)).not.toContain(SECRET);
  expect(root).toBeTruthy();
});
