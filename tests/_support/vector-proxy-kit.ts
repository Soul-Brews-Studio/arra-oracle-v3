// #3388: the VECTOR_URL proxy routes behind the real tenant-fetch layer. A fake remote store answers for EVERY space
// (default, cedar, a private relic space, a rowless vector); the proxy routes must narrow what it says to the caller's space.
import { Elysia } from 'elysia';

export const remoteCalls: string[] = [];
let ROWS: Array<{ id: string; text: string }> = [];
const remote = Bun.serve({
  port: 0,
  fetch(req) {
    const url = new URL(req.url);
    remoteCalls.push(url.pathname);
    const results = ROWS.map((r) => ({ id: r.id, type: 'learning', content: r.text, source_file: `${r.id}.md`, concepts: [], source: 'vector', score: 0.9 }));
    if (url.pathname === '/api/search') return Response.json({ results, total: results.length, offset: 0, limit: 50, mode: 'vector', vectorAvailable: true });
    if (url.pathname === '/api/compare') {
      return Response.json({ query: 'q', models: ['bge-m3', 'm2'], byModel: { 'bge-m3': { results, latency_ms: 1 }, m2: { results: results.slice().reverse(), latency_ms: 1 }, bad: { error: 'x' } },
        agreement: { top1: 1, top5_jaccard: 1, avg_rank_shift: 0, shared_ids: results.map((r) => r.id) } });
    }
    if (url.pathname === '/api/similar') return Response.json({ results, docId: url.searchParams.get('id') });
    if (url.pathname === '/api/map') {
      const documents = ROWS.map((r) => ({ id: r.id, type: 'learning', source_file: `${r.id}.md`, concepts: [], chunk_ids: [r.id, `${r.id}`], project: null, x: 0, y: 0, created_at: null }));
      return Response.json({ documents, total: documents.length });
    }
    if (url.pathname === '/api/vector/stats') {
      return Response.json({
        vector: { enabled: true, count: ROWS.length, collection: 'oracle_knowledge' },
        vectors: [{ key: 'bge-m3', model: 'bge-m3', collection: 'oracle_knowledge', count: ROWS.length, enabled: true }],
      });
    }
    return new Response('not found', { status: 404 });
  },
});
process.env.VECTOR_URL = `http://127.0.0.1:${remote.port}`;

const kit = await import('@tests/_support/vector-tenant-kit.ts');
ROWS = kit.ROWS.map((r) => ({ id: r.id, text: r.text }));
export const RELIC_TEXT: string = kit.RELIC_TEXT; // not a re-export: that import is hoisted above VECTOR_URL, and config reads it once
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
const similar = (await import('@/routes/vector/similar.ts')).default;
const map = (await import('@/routes/vector/map.ts')).default;
const stats = (await import('@/routes/vector/stats.ts')).default;
const compare = (await import('@/routes/vector/compare.ts')).default;
export const { handleSearch } = await import('@/server/handlers.ts');
export const stopRemote = () => remote.stop(true);
const handler = FETCH_WRAPS['tenant-fetch']((request) => new Elysia().use(similar).use(map).use(stats).use(compare).handle(request));

export const CEDAR = { 'X-Oracle-Tenant': 'cedar' };
export async function ask(route: string, headers: Record<string, string> = {}): Promise<{ status: number; text: string; json: any }> {
  const res = await handler(new Request(`http://local${route}`, { headers }));
  const text = await res.text();
  return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}
