// POST /api/indexer/vaults/ingest { space }: the rows land in that tenant, and an unknown space is refused.
import { afterAll, expect, test } from 'bun:test';
import { ingestKit } from './vaults-ingest-kit.ts';

const kit = await ingestKit();
afterAll(kit.cleanup);

test('an unknown space is a 400', async () => {
  const res = await kit.post({ projects: ['github.com/acme/one-oracle'], space: 'nowhere' });
  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ ok: false, error: 'Unknown space: nowhere' });
});

test('a known space receives the own notes, the default space nothing', async () => {
  const now = Date.now();
  kit.dbMod.sqlite.prepare("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('clinic', 'Clinic', 'active', ?, ?)").run(now, now);
  const res = await kit.post({ projects: ['github.com/acme/two-oracle'], space: 'clinic' });
  expect(res.status).toBe(200);
  const { job } = await res.json() as { job: { id: string; space: string } };
  expect((await kit.finished(job.id)).status).toBe('done');
  expect(kit.files('clinic').some((f) => f.endsWith('other.md'))).toBe(true);
  expect(kit.files('default')).toEqual([]);
});
