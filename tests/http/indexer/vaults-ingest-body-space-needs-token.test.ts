/** POST /api/indexer/vaults/ingest: a space named in the BODY must show that space's token (#3374). */
import { afterAll, expect, test } from 'bun:test';
import { ingestKit } from './vaults-ingest-kit.ts';

const kit = await ingestKit();
const saved = process.env.ORACLE_TENANT_TOKENS;
afterAll(() => { kit.cleanup(); if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

test('no header + body space acme with an acme token configured: 400 and no write', async () => {
  const now = Date.now();
  kit.dbMod.sqlite.prepare("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('acme', 'Acme', 'active', ?, ?)").run(now, now);
  process.env.ORACLE_TENANT_TOKENS = 'acme=acme-secret';
  const res = await kit.post({ projects: ['github.com/acme/two-oracle'], space: 'acme' });
  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ ok: false, error: 'tenant token required' });
  expect(kit.files('acme')).toEqual([]);
});
