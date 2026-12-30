// A space named with a capital letter in the ingest body is the lowercased space (#3388): where an earlier build left a
// `Blue` row in the tenants table, the job is recorded under `blue`, so the space's own caller can poll it.
import { afterAll, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';

const kit = await ingestKit();
afterAll(kit.cleanup);

test('the job of a body space `Blue` belongs to blue', async () => {
  const now = Date.now();
  kit.dbMod.sqlite.prepare("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('Blue', 'Blue', 'active', ?, ?)").run(now, now);
  kit.dbMod.forgetSpaceSpellingsForTests();
  const started = await runWithTenant('Blue', () => kit.post({ projects: ['github.com/acme/two-oracle'], space: 'Blue' }));
  expect(started.status).toBe(200);
  const { job } = await started.json() as { job: { id: string; space: string } };
  expect(job.space).toBe('blue');
  const poll = () => runWithTenant('blue', () => kit.routes.handle(new Request(`http://local/api/indexer/vaults/ingest/${job.id}`)));
  expect((await poll()).status).toBe(200);
  for (let i = 0; i < 200 && (await (await poll()).json() as { job: { status: string } }).job.status === 'running'; i++) await new Promise((r) => setTimeout(r, 25));
  expect(kit.files('blue').length).toBeGreaterThan(0);
  expect(kit.files('Blue')).toEqual([]);
});
