/**
 * POST /api/learn and PUT /api/learn/:id take a `tier`. New notes of an agents-only tier (learning, dream by default)
 * come from agents over MCP: the Studio's create answers 403. Edit, move and archive stay open to people.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let learn: { handle(r: Request): Response | Promise<Response> };
let tiersApp: { handle(r: Request): Response | Promise<Response> };
const send = (method: string, url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://local${url}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const create = (body: object, asAgent = false) => learn.handle(send('POST', '/api/learn', body, asAgent ? { 'x-arra-client': 'mcp' } : {}));
const patchTier = (key: string, body: object) => tiersApp.handle(send('PATCH', `/api/tiers/${key}`, body));
const rows = () => (h.sqlite.prepare('SELECT COUNT(*) n FROM oracle_documents').get() as { n: number }).n;
const tierById = (id: string) => (h.sqlite.prepare('SELECT tier FROM oracle_documents WHERE id = ?').get(id) as { tier: string }).tier;

beforeAll(async () => {
  h = await tierHarness('learn');
  learn = (await import('@/routes/learn/routes.gen.ts')).default;
  tiersApp = (await import('@/routes/tiers/routes.gen.ts')).default;
});
afterAll(() => h.restore());

test('the defaults: learning and dream are agents-only, every other tier is not', async () => {
  const { tiers } = await json(await tiersApp.handle(new Request('http://local/api/tiers')));
  expect(tiers.filter((t: { agents_only: boolean }) => t.agents_only).map((t: { key: string }) => t.key)).toEqual(['learning', 'dream']);
});

test('the Studio cannot create a note in an agents-only tier: 403 {error, tier}, nothing written', async () => {
  const res = await create({ pattern: 'a note from a person', tier: 'learning' });
  expect([res.status, await json(res)]).toEqual([403, { error: 'tier is agents-only', tier: 'learning' }]);
  expect((await create({ pattern: 'dreamt by a person', tier: 'dream' })).status).toBe(403);
  expect(rows()).toBe(0);
});

test('the same call over MCP (the proxy marks it) is allowed, writes tier: in the file and sets the column', async () => {
  const res = await create({ pattern: 'a note from an agent', tier: 'dream' }, true);
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(h.read(body.file)).toMatch(/^tier: dream$/m);
  expect(tierById(body.id)).toBe('dream');
});

test('a tier that is not agents-only takes the Studio create: file and column both say so', async () => {
  const res = await create({ pattern: 'a rule we live by', tier: 'principle' });
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(h.read(body.file)).toMatch(/^tier: principle$/m);
  expect(tierById(body.id)).toBe('principle');
});

test('no tier named = the default, and it is never refused (existing HTTP clients keep working)', async () => {
  const res = await create({ pattern: 'no tier given' });
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(h.read(body.file)).not.toMatch(/^tier:/m);
  expect(tierById(body.id)).toBe('learning');
});

test('an unknown tier is 400 and writes nothing', async () => {
  const before = rows();
  const res = await create({ pattern: 'to nowhere', tier: 'nowhere' }, true);
  expect(res.status).toBe(400);
  expect(rows()).toBe(before);
});

test('switching agents_only off lets the Studio create in that tier; switching it on closes it again', async () => {
  expect((await patchTier('learning', { agents_only: false })).status).toBe(200);
  expect((await create({ pattern: 'now a person may', tier: 'learning' })).status).toBe(200);
  await patchTier('learning', { agents_only: true });
  expect((await create({ pattern: 'closed again', tier: 'learning' })).status).toBe(403);
});

test('editing and moving stay open to people on an agents-only tier: PUT /api/learn/:id with tier moves the note', async () => {
  const made = await json(await create({ pattern: 'an agent wrote this', tier: 'dream' }, true));
  const edited = await learn.handle(send('PUT', `/api/learn/${made.id}`, { pattern: 'a person edited it', tier: 'principle' }));
  expect(edited.status).toBe(200);
  expect((await json(edited)).tier).toBe('principle');
  expect(h.read(made.file)).toMatch(/^tier: principle$/m);
  expect(tierById(made.id)).toBe('principle');
  const bad = await learn.handle(send('PUT', `/api/learn/${made.id}`, { tier: 'nowhere' }));
  expect(bad.status).toBe(400);
  expect(tierById(made.id)).toBe('principle');
});

test('archiving through PUT keeps where the note came from', async () => {
  const made = await json(await create({ pattern: 'to be archived', tier: 'retro' }));
  await learn.handle(send('PUT', `/api/learn/${made.id}`, { tier: 'archive' }));
  const row = h.sqlite.prepare('SELECT tier, previous_tier, archived_at FROM oracle_documents WHERE id = ?').get(made.id) as { tier: string; previous_tier: string; archived_at: number };
  expect(row).toMatchObject({ tier: 'archive', previous_tier: 'retro' });
  expect(row.archived_at).toBeGreaterThan(0);
});
