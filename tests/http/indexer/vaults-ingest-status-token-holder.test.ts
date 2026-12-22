// A job started into space B from header A (the Studio page's picker) is polled by the caller who shows B's token (#3388);
// one who does not stays at 404.
import { afterAll, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';

process.env.ORACLE_MCP_HTTP_TOKEN = 'master-secret';
const saved = process.env.ORACLE_TENANT_TOKENS;
const kit = await ingestKit();
afterAll(() => { delete process.env.ORACLE_MCP_HTTP_TOKEN; if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; kit.cleanup(); });

const read = (id: string, space: string | undefined, headers: Record<string, string> = {}) =>
  runWithTenant(space, () => kit.routes.handle(new Request(`http://local/api/indexer/vaults/ingest/${id}`, { headers })));

test("the holder of clinic's token reads clinic's job from another header; without it, 404", async () => {
  const now = Date.now();
  kit.dbMod.sqlite.prepare("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('clinic', 'Clinic', 'active', ?, ?)").run(now, now);
  // started by the admin: the project is not clinic's own, so clinic itself may not pick it (#3388)
  const started = await runWithTenant('clinic', () => kit.routes.handle(new Request('http://local/api/indexer/vaults/ingest', {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer master-secret' },
    body: JSON.stringify({ projects: ['github.com/acme/two-oracle'], space: 'clinic' }),
  })));
  const { job } = await started.json() as { job: { id: string } };
  await kit.finished(job.id).catch(() => {});
  process.env.ORACLE_TENANT_TOKENS = 'clinic=clinic-secret,cedar=cedar-secret';
  expect((await read(job.id, undefined, { 'X-Oracle-Tenant-Token': 'clinic-secret' })).status).toBe(200);
  expect((await read(job.id, 'cedar', { 'X-Oracle-Tenant-Token': 'clinic-secret' })).status).toBe(200);
  expect((await read(job.id, 'cedar', { 'X-Oracle-Tenant-Token': 'cedar-secret' })).status).toBe(404);
  expect((await read(job.id, undefined)).status).toBe(404);
});
