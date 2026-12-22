// GET /api/indexer/vaults/ingest/:id answers a space its own job only: another space's id is a 404 (#3388).
// The master token (the store admin) reads any job.
import { afterAll, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';

process.env.ORACLE_MCP_HTTP_TOKEN = 'master-secret';
const kit = await ingestKit();
afterAll(() => { delete process.env.ORACLE_MCP_HTTP_TOKEN; kit.cleanup(); });

const read = (id: string, space: string | undefined, headers: Record<string, string> = {}) =>
  runWithTenant(space, () => kit.routes.handle(new Request(`http://local/api/indexer/vaults/ingest/${id}`, { headers })));

test('the owning space reads its job; another space gets 404; the admin gets it', async () => {
  const now = Date.now();
  kit.dbMod.sqlite.prepare("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('clinic', 'Clinic', 'active', ?, ?)").run(now, now);
  // started by the admin: the project is not clinic's own, so clinic itself may not pick it (#3388)
  const started = await runWithTenant('clinic', () => kit.routes.handle(new Request('http://local/api/indexer/vaults/ingest', {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer master-secret' },
    body: JSON.stringify({ projects: ['github.com/acme/two-oracle'], space: 'clinic' }),
  })));
  const { job } = await started.json() as { job: { id: string } };
  for (let i = 0; i < 200; i++) {
    const { job: now } = await (await read(job.id, 'clinic')).json() as { job: { status: string } };
    if (now.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 25));
  }

  expect((await read(job.id, 'clinic')).status).toBe(200);
  expect((await read(job.id, 'cedar')).status).toBe(404);
  expect((await read(job.id, undefined)).status).toBe(404);
  expect((await read(job.id, 'cedar', { Authorization: 'Bearer master-secret' })).status).toBe(200);
});
