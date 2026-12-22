// Three spaces learn a note each into the shared folder; then the owner indexes the default space, then the private one. Everybody keeps the own
// note (read, edit, delete, restore), and the private space's note stays shut to the others, although the index runs put rows on every file.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { acme, admin, beforeTheServer, code, master, put, relic, rows, SETTINGS, text } from '@tests/_support/file-owner-kit.ts';

const SPACES = { default: {}, acme, relic } as Record<string, Record<string, string>>;
const HAND = 'ψ/memory/learnings/by-hand.md';
const mine: Record<string, { id: string; file: string }> = {};
let server: StartedServer;
const ask = async (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) => {
  const res = await fetch(`${server.baseUrl}/api/v1/${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: res.status, text: await res.text() };
};
beforeAll(async () => {
  put(HAND, '---\nid: an-id-of-its-own\ntype: learning\n---\n# By hand\n\nnote of nobody else\n');
  await beforeTheServer(() => {});
  server = await startServer({ timeoutMs: 45_000, env: { ...SETTINGS, GHQ_ROOT: `${code}-ghq` } });
  for (const [space, headers] of Object.entries(SPACES)) mine[space] = JSON.parse((await ask('POST', 'learn', headers, { pattern: `secret of ${space}` })).text);
}, 60_000);
afterAll(async () => { await server?.stop(); });

async function everyoneKeepsTheirs() {
  for (const [space, headers] of Object.entries(SPACES)) {
    const { id, file } = mine[space]!, q = encodeURIComponent(file);
    for (const path of [`read?id=${id}`, `read?file=${q}`, `file?path=${q}`]) expect([space, path, (await ask('GET', path, headers)).text.includes(`secret of ${space}`)]).toEqual([space, path, true]);
    expect([space, (await ask('PUT', `learn/${id}`, headers, { pattern: `secret of ${space}`, tier: 'learning' })).status]).toEqual([space, 200]);
    for (const tier of ['archive', 'learning']) {
      const moved = await ask('POST', 'tiers/move', headers, { source_file: file, tier });
      expect([space, tier, moved.status, text(file).includes(`tier: ${tier}`)]).toEqual([space, tier, 200, true]);
    }
  }
}
async function relicStaysShut() {
  const { file } = mine.relic!, q = encodeURIComponent(file), before = text(file);
  const ids = rows<{ id: string }>("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default'", file).map((row) => row.id);
  for (const headers of [{}, acme, master, admin, { ...master, 'x-oracle-tenant': '*' }]) {
    for (const path of [`read?file=${q}`, `file?path=${q}`, ...ids.map((id) => `read?id=${encodeURIComponent(id)}`)]) expect([path, (await ask('GET', path, headers)).text.includes('secret of relic')]).toEqual([path, false]);
    expect((await ask('POST', 'tiers/move', headers, { source_file: file, tier: 'archive' })).status).toBeGreaterThanOrEqual(400);
    for (const id of ids) expect((await ask('PUT', `learn/${encodeURIComponent(id)}`, headers, { tier: 'archive' })).status).toBeGreaterThanOrEqual(400);
  }
  expect(text(file)).toBe(before);
  return ids.length;
}
const index = async (headers: Record<string, string>) => { expect((await ask('POST', 'indexer/reindex', { ...master, ...headers }, { wait: true })).status).toBe(200); };

test('before any index run', async () => { await everyoneKeepsTheirs(); await relicStaysShut(); });

test('after a run of the default space', async () => {
  await index({});
  expect(rows("SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ?", mine.acme!.file)).toHaveLength(2);
  await everyoneKeepsTheirs();
  expect(await relicStaysShut()).toBeGreaterThan(0);
}, 60_000);

test('after a run of the private space as well: the default space keeps its notes, one written by hand included', async () => {
  await index(relic);
  expect(rows("SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ?", mine.default!.file)).toHaveLength(2);
  await everyoneKeepsTheirs();
  expect(await relicStaysShut()).toBeGreaterThan(0);
  expect((await ask('GET', `read?file=${encodeURIComponent(HAND)}`)).text).toContain('note of nobody else');
  expect((await ask('POST', 'tiers/move', {}, { source_file: HAND, tier: 'archive' })).status).toBe(200);
}, 60_000);
