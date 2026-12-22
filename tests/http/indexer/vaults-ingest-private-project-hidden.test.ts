// #3383: a vault whose project belongs to a private space is not listed and cannot be ingested into another space.
// The ingest answer is the same as for a project the scan never found, so it does not say the vault exists.
import { afterAll, expect, test } from 'bun:test';
import { ingestKit } from './vaults-ingest-kit.ts';

const MASTER = 'master-for-tests'; // not from the connect kit: it loads the config before the fixture sets the paths
const asMaster = () => ({ authorization: `Bearer ${MASTER}` });
const savedPrivate = process.env.ORACLE_PRIVATE_SPACES;
const savedMaster = process.env.ORACLE_MCP_HTTP_TOKEN;
process.env.ORACLE_PRIVATE_SPACES = 'relic';
process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;
const kit = await ingestKit();
kit.put('github.com/relic/r/ψ/memory/learnings/secret.md', '# Secret\n\nprivate-space note');
afterAll(() => { kit.cleanup(); if (savedPrivate === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = savedPrivate; if (savedMaster === undefined) delete process.env.ORACLE_MCP_HTTP_TOKEN; else process.env.ORACLE_MCP_HTTP_TOKEN = savedMaster; });

test('the private-space vault is a 400 unknown pick, and nothing is indexed', async () => {
  const res = await kit.post({ projects: ['github.com/relic/r'] }, asMaster());
  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ ok: false, unknown: ['github.com/relic/r'] });
  expect(kit.files('default')).toEqual([]);
});

test('the vault list does not show it; the other vaults stay listed', async () => {
  const list = await (await kit.routes.handle(new Request('http://local/api/indexer/vaults'))).json() as { vaults: Array<{ project: string }> };
  const projects = list.vaults.map((v) => v.project);
  expect(projects.some((p) => p.includes('relic'))).toBe(false);
  expect(projects).toContain('github.com/acme/one-oracle');
});
