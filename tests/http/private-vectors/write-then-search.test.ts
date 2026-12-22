// A switched-on private space finds its own notes by meaning, over HTTP and MCP, from its own store only (#3436).
import { afterAll, expect, test } from 'bun:test';
import { ask, catchUpIdle, dbMod, folderOf, KEYS, learn, local, meaning, sqlite, stored, todo } from '@tests/_support/private-live-kit.ts';
import { runInCallSpace } from '@/mcp/tenant.ts';
import { handleLearn } from '@/tools/learn.ts';
import { handleSearch } from '@/tools/search/handler.ts';
import type { ToolContext } from '@/tools/types.ts';
import fs from 'node:fs';

afterAll(local.stop);
const shared: string[] = [];
const refuse = new Proxy({}, { get: (_t, name) => (...args: unknown[]) => { shared.push(`${String(name)} ${JSON.stringify(args)}`); throw new Error('shared store'); } });
const ctx = { db: dbMod.db, sqlite, vectorStore: refuse, vectorStatus: 'degraded', vectorReason: 'made-up' } as unknown as ToolContext;
const mcp = async (space: string, work: () => Promise<{ content: Array<{ text?: string }> }>) => {
  const answer = await runInCallSpace({ requestInfo: { headers: { 'x-oracle-tenant': space, 'x-oracle-tenant-token': KEYS[space]! } } }, space, work);
  await catchUpIdle();
  return JSON.parse(answer.content[0]!.text!);
};

test('a note is found by its meaning, with its text and type from the database', async () => {
  const id = await learn('relic', 'The first made-up note is about amber');
  expect(await stored('relic')).toEqual([{ id, stamp: 'relic' }]);
  expect(todo()).toEqual([]);
  const { body } = await ask('relic', 'GET', '/api/search?mode=vector&q=zzz+amber');
  expect(body).toMatchObject({ mode: 'vector', vectorAvailable: true });
  expect(body.warning).toBeUndefined();
  expect(body.results[0]).toMatchObject({ id, source: 'vector', type: 'learning', model: 'private' });
  expect(body.results[0].content).toContain('made-up note is about amber');
  expect(fs.statSync(folderOf('relic')).mode & 0o777).toBe(0o700);
});

test('hybrid search joins both kinds of match', async () => {
  const { body } = await ask('relic', 'GET', '/api/search?q=first+amber');
  expect(body.results[0].source).toBe('hybrid');
});

test('two spaces side by side: each has its own store and finds its own notes only', async () => {
  const theirs = await learn('cedar', 'Another made-up note, also about amber');
  expect(await stored('cedar')).toEqual([{ id: theirs, stamp: 'cedar' }]);
  expect(await meaning('cedar', 'zzz amber')).toEqual([theirs]);
  expect(await meaning('relic', 'zzz amber')).not.toContain(theirs);
});

test('an edited note is found by its new meaning', async () => {
  const id = await learn('relic', 'A made-up note that starts with birds');
  expect(await meaning('relic', 'zzz birds')).toEqual([id]);
  expect((await ask('relic', 'PUT', `/api/learn/${id}`, { pattern: 'A made-up note that ends with cloud' })).status).toBe(200);
  expect(await meaning('relic', 'zzz cloud')).toEqual([id]);
  expect(await meaning('relic', 'zzz birds')).toEqual([]);
});

test('filters hold for these hits too', async () => {
  const { body } = await ask('relic', 'GET', '/api/search?mode=vector&type=principle&q=zzz+amber');
  expect(body.results).toEqual([]);
});

test('MCP learn and search use the same store, also when the shared embedder is down, and never ask the shared one', async () => {
  const saved = await mcp('relic', () => handleLearn(ctx, { pattern: 'A made-up note over MCP about dew' }) as never);
  expect(saved).toMatchObject({ success: true, embedding: 'enqueued' });
  const found = await mcp('relic', () => handleSearch(ctx, { query: 'zzz dew' }) as never);
  expect(found.results[0]).toMatchObject({ id: saved.id, source: 'hybrid', model: 'private' }); // its words match too
  expect(found.metadata).toMatchObject({ vectorAvailable: true });
  expect(found.metadata.warning).toBeUndefined();
  expect((await mcp('cedar', () => handleSearch(ctx, { query: 'zzz dew' }) as never)).results.map((hit: { id: string }) => hit.id)).not.toContain(saved.id);
  expect(shared).toEqual([]);
});

test('the tier list, which a peer can ask for through a proxy, reads no store', async () => {
  const asked = local.asked.length, before = fs.statSync(folderOf('relic')).atimeMs;
  expect((await ask('relic', 'GET', '/api/tiers')).status).toBe(200);
  expect(local.asked.length).toBe(asked);
  expect(fs.statSync(folderOf('relic')).atimeMs).toBe(before);
});
