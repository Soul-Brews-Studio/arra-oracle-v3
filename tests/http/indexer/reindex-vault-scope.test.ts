// POST /api/indexer/reindex with the real indexer (#3388): what a whole-root run, a one-file run, an ingest and a private space's own run read.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';
import { linkInRoot, THEIRS, THEIR_NOTE } from './linked-vault-kit.ts';

const MASTER = 'master-for-tests'; // not from the connect kit: it loads the config before the fixture sets the paths
const asMaster = () => ({ authorization: `Bearer ${MASTER}` });
const tokenOf = (space: string) => ['tok', space].join('-');
const env: Record<string, string | undefined> = {
  ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: `relic=${tokenOf('relic')}`, ORACLE_INDEX_FOLLOW_LINKS_OUT: undefined,
  ORACLE_MCP_HTTP_TOKEN: MASTER,
};
const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
const put = (values: Record<string, string | undefined>) => { for (const [k, v] of Object.entries(values)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
put(env);
const kit = await ingestKit();
const KEPT = 'github.com/relic/r/ψ/memory/learnings/kept.md';
const RETRO = 'ψ/memory/retrospectives/2026-12/01/10.00_own.md';
kit.put(KEPT, '# Kept\n\nwritten in the private space');
kit.put(THEIRS, THEIR_NOTE);
kit.put('ψ/memory/learnings/shared.md', '# Shared\n\nthe root vault');
kit.put(RETRO, '## Own\nA retrospective of the root vault, long enough to be stored as one section.\n');
kit.put('elsewhere/r.md', '## Else\nA page that sits outside every vault, long enough to be stored as one section.\n');
linkInRoot('github.com/free/alias/ψ', 'github.com/relic/r/ψ');
linkInRoot('ψ/memory/retrospectives/linked.md', 'elsewhere/r.md');
afterAll(() => { kit.cleanup(); put(saved); });

const fetcher = createTenantFetch((request) => kit.routes.handle(request));
const post = async (route: string, body: unknown, headers: Record<string, string> = asMaster()) => {
  const res = await fetcher(new Request(`http://local/api/indexer/${route}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  }));
  return await res.json() as Record<string, any>;
};
const RELIC = { [TENANT_HEADER]: 'relic', [TENANT_TOKEN_HEADER]: tokenOf('relic') };
const at = (rel: string) => path.join(process.env.ORACLE_REPO_ROOT!, rel);
const retros = () => kit.files('default').filter((f) => f.includes('/retrospectives/'));

test('one file: a retrospective of the vault is stored, a path that is not in it is refused', async () => {
  expect((await post('reindex', { scope: 'retro-file', filePath: at('ψ/memory/retrospectives/linked.md') })).ok).toBe(false);
  expect(retros()).toEqual([]);
  expect((await post('reindex', { scope: 'retro-file', filePath: at(RETRO) })).ok).toBe(true);
  expect([...new Set(retros())]).toEqual([RETRO]);
});

test('a whole-root run indexes every shared vault', async () => {
  expect((await post('reindex', {})).ok).toBe(true);
  const files = kit.files('default');
  expect(files).toContain(THEIRS);
  expect(files).toContain('ψ/memory/learnings/shared.md');
  expect(files.filter((f) => f.endsWith('kept.md') || f.endsWith('linked.md'))).toEqual([]);
});

test('an ingest offers the vaults that are in their own place', async () => {
  expect(await post('vaults/ingest', { projects: ['github.com/free/alias'] })).toMatchObject({ ok: false, unknown: ['github.com/free/alias'] });
  const { job } = await post('vaults/ingest', { projects: ['github.com/acme/one-oracle'] });
  await kit.finished(job.id);
  expect(kit.files('default')).toContain('ψ/memory/learnings/own-note.md');
  expect(kit.files('default').filter((f) => f.endsWith('kept.md'))).toEqual([]);
});

test("the private space's own run indexes its own project", async () => {
  const body = await post('reindex', {}, RELIC);
  expect(body).toMatchObject({ ok: true, ownProjects: ['github.com/relic/r'] });
  expect(kit.files('relic')).toEqual([KEPT]);
  expect(fs.existsSync(at(KEPT))).toBe(true);
});
