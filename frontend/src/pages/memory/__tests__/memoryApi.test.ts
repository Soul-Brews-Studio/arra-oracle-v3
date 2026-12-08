import { describe, expect, test } from 'bun:test';
import {
  approveSuggestion, fetchMemoryRecall, fetchMemoryStats, listConsolidationSuggestions, rejectSuggestion, unwrap,
  type Fetcher,
} from '../../../api/memory';
import type { ConsolidationSuggestion } from '../consolidationModel';

type Call = { url: string; init?: RequestInit };

function fake(status: number, body: unknown, calls: Call[] = []): Fetcher {
  return async (url, init) => {
    calls.push({ url, init });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
}

const item: ConsolidationSuggestion = {
  id: 'a->b', original: { id: 'a', title: 'A' }, suggested: { id: 'b', title: 'B' },
  confidence: 0.9, reason: 'newer', source: 'similarity-sweep',
};

describe('memory API client', () => {
  test('unwrap prefers the envelope data and keeps bare bodies', () => {
    expect(unwrap({ success: true, data: { total: 1 } })).toEqual({ total: 1 });
    expect(unwrap({ total: 2 })).toEqual({ total: 2 });
  });

  test('recall sends limit/q/asOf and unwraps the v1 envelope', async () => {
    const calls: Call[] = [];
    const res = await fetchMemoryRecall({ q: ' deploy ', asOf: '2026-06-01', limit: 5 },
      fake(200, { success: true, data: { total: 1, items: [{ id: 'm1' }] } }, calls));
    expect(res.total).toBe(1);
    expect(res.items).toHaveLength(1);
    const url = new URL(calls[0].url, 'http://x');
    expect(url.pathname.endsWith('/memory/recall')).toBe(true);
    expect(Object.fromEntries(url.searchParams)).toEqual({ limit: '5', q: 'deploy', asOf: '2026-06-01' });
  });

  test('stats normalizes and reports invalid JSON / non-ok responses', async () => {
    expect((await fetchMemoryStats(fake(200, { data: { total: '3' } }))).total).toBe(3);
    await expect(fetchMemoryStats(fake(200, '{bad'))).rejects.toThrow('/api/memory/stats returned invalid JSON');
    await expect(fetchMemoryStats(fake(503, { error: 'offline' }))).rejects.toThrow('/api/memory/stats returned 503: offline');
  });

  test('consolidation list reads the live payload shape', async () => {
    const list = await listConsolidationSuggestions(50, fake(200, { success: true, total: 1, suggestions: [{ id: 'a->b', oldId: 'a', newId: 'b' }] }));
    expect(list.map((s) => s.id)).toEqual(['a->b']);
  });

  test('approve and reject POST to the suggestion routes with JSON bodies', async () => {
    const calls: Call[] = [];
    await approveSuggestion(item, fake(200, { success: true }, calls));
    await rejectSuggestion(item, 'nope', fake(200, { success: true }, calls));
    expect(calls[0].url.endsWith('/memory/consolidation/suggestions/a-%3Eb/approve')).toBe(true);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ oldId: 'a', newId: 'b', reason: 'newer' });
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[1].url.endsWith('/reject')).toBe(true);
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ reason: 'nope' });
  });

  test('a 404 on approve is an error, not a silent direct supersede', async () => {
    const calls: Call[] = [];
    await expect(approveSuggestion(item, fake(404, { success: false, error: 'not found' }, calls))).rejects.toThrow('404');
    expect(calls).toHaveLength(1);
  });
});
