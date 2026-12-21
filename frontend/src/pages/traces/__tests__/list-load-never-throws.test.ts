/** #3369: loadTraceList turns a non-OK answer and a dead network into a value, so the page never crashes on them. */
import { afterEach, expect, test } from 'bun:test';
import { fakeServer } from './kit';
import { loadTraceList } from '../api';

let server: ReturnType<typeof fakeServer> | null = null;
afterEach(() => server?.restore());

test('a 400 with an error body is { ok: false } carrying the status and the server words', async () => {
  server = fakeServer({ 'GET /api/traces': [400, { error: 'pick a space' }] });
  expect(await loadTraceList({ status: 'all', project: '', query: '', offset: 0 })).toEqual({ ok: false, status: 400, message: 'pick a space' });
});

test('a fetch that throws is { ok: false, status: 0 }', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  try {
    expect(await loadTraceList({ status: 'all', project: '', query: '', offset: 0 })).toEqual({ ok: false, status: 0, message: 'offline' });
  } finally { globalThis.fetch = real; }
});
