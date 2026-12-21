/** POST /api/indexer/vaults/ingest never writes into a private space, whatever token comes with it (#3374). */
import { afterAll, expect, test } from 'bun:test';
import { ingestKit } from './vaults-ingest-kit.ts';

const kit = await ingestKit();
const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, priv: process.env.ORACLE_PRIVATE_SPACES };
afterAll(() => {
  kit.cleanup();
  for (const [k, v] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_PRIVATE_SPACES', saved.priv]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

test('body space relic is a 403 even with the relic token, and writes nothing', async () => {
  const now = Date.now();
  kit.dbMod.sqlite.prepare("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('relic', 'Relic', 'active', ?, ?)").run(now, now);
  process.env.ORACLE_TENANT_TOKENS = 'relic=relic-secret';
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const res = await (await import('@/routes/indexer/routes.gen.ts')).default.handle(new Request('http://local/api/indexer/vaults/ingest', {
    method: 'POST', headers: { 'content-type': 'application/json', 'X-Oracle-Tenant-Token': 'relic-secret' },
    body: JSON.stringify({ projects: ['github.com/acme/two-oracle'], space: 'relic' }),
  }));
  expect(res.status).toBe(403);
  expect(kit.files('relic')).toEqual([]);
});
