import { describe, expect, test } from 'bun:test';
import { forumThreadsQuery, normalizeThreads, readApiJson, toThread, unwrapEnvelope } from '../../../api/forum';
import { forumEndpointFor, formatForumDate, statusCounts, statusTone } from '../forumModel';

describe('forum api helpers (ported from the retired api/forum.ts)', () => {
  test('toThread coerces ids, titles and counts, and rejects unusable rows', () => {
    expect(toThread({ id: '7', title: ' ', message_count: '3', created_at: 'x' })).toEqual({
      id: 7, title: 'Thread 7', status: 'active', message_count: 3, created_at: 'x', issue_url: null,
    });
    expect(toThread({ id: 'abc' })).toBeNull();
    expect(toThread(null)).toBeNull();
  });

  test('normalizeThreads drops bad rows and falls back to the row count for total', () => {
    expect(normalizeThreads({ threads: [{ id: 1 }, { id: 'x' }] as never })).toMatchObject({ total: 1 });
    expect(normalizeThreads(null)).toEqual({ threads: [], total: 0 });
  });

  test('query defaults to limit=50 and adds status when given', () => {
    expect(forumThreadsQuery()).toBe('limit=50');
    expect(forumThreadsQuery({ status: 'pending', offset: 10 })).toBe('limit=50&offset=10&status=pending');
  });

  test('unwrapEnvelope prefers data and passes bare bodies through', () => {
    expect(unwrapEnvelope({ success: true, data: { threads: [] }, threads: [1] })).toEqual({ threads: [] });
    expect(unwrapEnvelope({ threads: [] })).toEqual({ threads: [] });
  });

  test('readApiJson surfaces the server error with path and status', async () => {
    const bad = new Response(JSON.stringify({ error: 'Invalid status' }), { status: 400 });
    await expect(readApiJson(bad, '/api/threads')).rejects.toThrow('/api/threads returned 400: Invalid status');
    const ok = new Response(JSON.stringify({ success: true, data: { total: 2 } }), { status: 200 });
    await expect(readApiJson(ok, '/api/threads')).resolves.toEqual({ total: 2 });
  });
});

describe('forum view-model', () => {
  test('endpoint shown to the user matches the request', () => {
    expect(forumEndpointFor('all')).toBe('/api/threads?limit=50');
    expect(forumEndpointFor('closed')).toBe('/api/threads?limit=50&status=closed');
  });

  test('status tones and date fallback', () => {
    expect(statusTone('answered')).toContain('success');
    expect(statusTone('weird')).toContain('red');
    expect(formatForumDate('')).toBe('unknown');
    expect(formatForumDate('nope')).toBe('unknown');
  });

  test('statusCounts ignores unknown statuses', () => {
    const rows = ['active', 'active', 'closed', 'other'].map((status, id) => ({ id, title: 't', status, message_count: 0, created_at: '' }));
    expect(statusCounts(rows)).toEqual({ active: 2, answered: 0, pending: 0, closed: 1 });
  });
});
