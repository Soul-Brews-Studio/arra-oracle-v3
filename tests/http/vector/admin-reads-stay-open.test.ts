// The gate is for writes, export and the passthrough. An ordinary read keeps its own (tenant) rules and is not an admin matter.
import { expect, test } from 'bun:test';
import { needsStoreAdmin } from '@/routes/vector/index.ts';
import { TENANTS_ONLY_ENV, send } from './admin-kit.ts';

test('GET /api/vector/status with no credential is not stopped by the admin gate', async () => {
  const res = await send(TENANTS_ONLY_ENV, 'GET', '/api/vector/status');
  expect(res.status).not.toBe(401);
  expect(res.text).not.toContain('Admins only');
});

test('reads of search-side routes are not covered', () => {
  for (const path of ['/api/vector/status', '/api/vector/stats', '/api/similar', '/api/vector/config']) expect(needsStoreAdmin('GET', path)).toBe(false);
});

test('a write elsewhere on the server (the hook is app-wide once mounted) is not this gate', () => {
  for (const path of ['/api/learn', '/api/thread', '/api/vectorish']) expect(needsStoreAdmin('POST', path)).toBe(false);
});
