// #3388: which POSTs the space-create gate lets on under an unknown space because they only read (src/middleware/space-create-reads.ts).
import { expect, test } from 'bun:test';
import { postOnlyReads } from '@/middleware/space-create-reads.ts';

const req = (path: string, body?: unknown, init: { method?: string; type?: string | null } = {}) => new Request(`http://localhost:47778${path}`, {
  method: init.method ?? 'POST',
  headers: init.type === null ? {} : { 'content-type': init.type ?? 'application/json' },
  ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
});

test('sign-in and sign-out, whatever the body', async () => {
  expect(await postOnlyReads(req('/api/auth/login', { any: 'thing' }))).toBe(true);
  expect(await postOnlyReads(req('/api/auth/logout'))).toBe(true);
});

test('verify is for the owner: no body makes it a read here', async () => {
  for (const body of [{}, { check: true }, { check: false }]) expect(await postOnlyReads(req('/api/verify', body))).toBe(false);
});

test('tiers/resolve: a dry run unless dry_run is false; no body is a dry run', async () => {
  for (const body of [undefined, {}, { dry_run: true }]) expect(await postOnlyReads(req('/api/tiers/resolve', body))).toBe(true);
  for (const body of [{ dry_run: false }, { dry_run: 'true' }, { dry_run: null }]) expect(await postOnlyReads(req('/api/tiers/resolve', body))).toBe(false);
});

test('connect/token: only with an invite code', async () => {
  expect(await postOnlyReads(req('/api/connect/token', { invite: 'abc', name: 'Zed' }))).toBe(true);
  for (const body of [undefined, {}, { invite: '' }, { invite: ' ' }, { invite: 5 }, { name: 'Zed' }]) expect(await postOnlyReads(req('/api/connect/token', body))).toBe(false);
});

test('any doubt is a write: not JSON, not an object, another content type, too large', async () => {
  expect(await postOnlyReads(req('/api/tiers/resolve', '{dry_run:true'))).toBe(false);
  expect(await postOnlyReads(req('/api/tiers/resolve', [{ dry_run: true }]))).toBe(false);
  expect(await postOnlyReads(req('/api/tiers/resolve', '"dry_run"'))).toBe(false);
  expect(await postOnlyReads(req('/api/tiers/resolve', { dry_run: true }, { type: 'text/plain' }))).toBe(false);
  expect(await postOnlyReads(req('/api/tiers/resolve', { dry_run: true }, { type: null }))).toBe(false);
  expect(await postOnlyReads(req('/api/tiers/resolve', { dry_run: true, pad: 'x'.repeat(70_000) }))).toBe(false);
});

test('the last duplicate key decides, as it does for the route', async () => {
  expect(await postOnlyReads(req('/api/tiers/resolve', '{"dry_run":true,"dry_run":false}'))).toBe(false);
});

test('exact paths and POST only', async () => {
  for (const path of ['/api/tiers/resolve/', '/api/tiers/resolve/x', '/api/auth/login/x', '/api/v1/verify', '/api/learn', '/api/plugins/arra', '/api/toString']) expect(await postOnlyReads(req(path, {}))).toBe(false);
  for (const method of ['PUT', 'PATCH', 'DELETE']) expect(await postOnlyReads(req('/api/tiers/resolve', { dry_run: true }, { method }))).toBe(false);
});

test('the route still reads the body afterwards', async () => {
  const request = req('/api/tiers/resolve', { dry_run: true });
  expect(await postOnlyReads(request)).toBe(true);
  expect(await request.json()).toEqual({ dry_run: true });
});
