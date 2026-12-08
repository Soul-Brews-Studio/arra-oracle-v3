import { afterEach, describe, expect, test } from 'bun:test';
import { docsPath, tiersClient } from '../../../api/tiers';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Replace fetch with a recorder that answers `body`. */
function mock(body: unknown, status = 200) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

describe('/api/tiers client', () => {
  test('GET /api/tiers reads tiers and views; a missing views means Superseded is on', async () => {
    mock({ tiers: [{ key: 'a' }] });
    expect(await tiersClient.tiers()).toEqual({ tiers: [{ key: 'a' } as never], views: { superseded: { enabled: true } }, humanMove: false });
    mock({ tiers: [], views: { superseded: { enabled: false } } });
    expect((await tiersClient.tiers()).views.superseded.enabled).toBe(false);
  });
  test('human_move is read as a boolean and is false unless the server says true', async () => {
    mock({ tiers: [], human_move: true });
    expect((await tiersClient.tiers()).humanMove).toBe(true);
    mock({ tiers: [], human_move: 'yes' });
    expect((await tiersClient.tiers()).humanMove).toBe(false);
  });
  test('PUT /api/tiers sends the tiers, the views and human_move', async () => {
    const calls = mock({ ok: true });
    await tiersClient.saveTiers([], { superseded: { enabled: false } }, true);
    expect(calls[0]).toMatchObject({ method: 'PUT', body: { tiers: [], views: { superseded: { enabled: false } }, human_move: true } });
    expect(calls[0].url).toEndWith('/api/tiers');
  });
  test('POST /api/tiers/move sends source_file and tier (Archive and Restore are moves)', async () => {
    const calls = mock({ ok: true, wrote: 'frontmatter', reindexed: 1 });
    await tiersClient.move('ψ/memory/learnings/a.md', 'archive');
    expect(calls[0]).toMatchObject({ method: 'POST', body: { source_file: 'ψ/memory/learnings/a.md', tier: 'archive' } });
    expect(calls[0].url).toEndWith('/api/tiers/move');
  });
  test('POST /api/tiers/resolve sends dry_run; a preview lists moves', async () => {
    const calls = mock({ moves: [{ from: 'learning', to: 'inbox', count: 120 }] });
    expect(await tiersClient.resolve(true)).toEqual({ moves: [{ from: 'learning', to: 'inbox', count: 120 }], applied: undefined });
    await tiersClient.resolve(false);
    expect(calls.map((c) => c.body)).toEqual([{ dry_run: true }, { dry_run: false }]);
    expect(calls[0].url).toEndWith('/api/tiers/resolve');
  });
  test('a non-2xx answer throws with the path, the status and the server message', async () => {
    mock({ error: 'bad tier' }, 400);
    await expect(tiersClient.resolve(true)).rejects.toThrow('/api/tiers/resolve returned 400: bad tier');
  });
  test('the docs path carries limit, offset and q, and encodes the key', () => {
    expect(docsPath('learning')).toBe('/tiers/learning/docs');
    expect(docsPath('client notes', { limit: 30, offset: 60, q: ' pkill ' })).toBe('/tiers/client%20notes/docs?limit=30&offset=60&q=pkill');
  });
  test('the docs request sends `sort` (the server sorts), and the call carries it', async () => {
    expect(docsPath('learning', { limit: 30, sort: 'title' })).toBe('/tiers/learning/docs?limit=30&sort=title');
    expect(docsPath('learning', { q: 'x', sort: 'relevance' })).toBe('/tiers/learning/docs?q=x&sort=relevance');
    const calls = mock({ docs: [], total: 0 });
    await tiersClient.docs('learning', { limit: 30, sort: 'oldest' });
    expect(calls[0].url).toEndWith('/api/tiers/learning/docs?limit=30&sort=oldest');
  });
});
