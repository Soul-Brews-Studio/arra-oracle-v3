// #3383: a private space has no vectors (keyword only). Its owner, with the space header, still gets keyword hits and no error;
// the shared store's rows (other spaces) never show up in the private space, and the default space never sees relic.
import { expect, test } from 'bun:test';
import { search } from './_tenant-vector-fixture.ts';
import { sqlite } from '@/db/index.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES ('relic','relic','active',1,1)").run();
sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('relic-aardvark','relic','learning','relic/a.md','[]',1,1,1)").run();
sqlite.prepare("INSERT INTO oracle_fts (id, content, concepts) VALUES ('relic-aardvark','aardvark tunnels under the private roots','')").run();

test('relic search (hybrid): keyword hit from its own note, no error, no foreign rows', async () => {
  const { status, body } = await search('relic', 'q=aardvark&limit=10');
  expect(body).not.toHaveProperty('error');
  expect(status).toBe(200);
  const ids = body.results.map((r) => r.id);
  expect(ids).toContain('relic-aardvark');
  expect(ids.every((id) => id === 'relic-aardvark')).toBe(true);
});

test('default space does not see relic text', async () => {
  const { status, body } = await search('default', 'q=aardvark&limit=10');
  expect(status).toBe(200);
  expect(body.results.map((r) => r.id)).not.toContain('relic-aardvark');
});
