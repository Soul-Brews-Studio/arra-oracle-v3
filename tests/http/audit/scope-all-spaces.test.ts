// X-Oracle-Tenant: * on GET /api/audit is the store admin's read: every space but the private ones (#3388).
import { afterAll, expect, test } from 'bun:test';
import { ask, clear, ids } from './audit-kit.ts';

afterAll(clear);

test('the master token reads every space except a private one; rows from before 0061 (no space) stay out', async () => {
  const { status, body } = await ask({ 'X-Oracle-Tenant': '*', Authorization: 'Bearer master-secret' });
  expect(status).toBe(200);
  expect(ids(body)).toEqual(['req-blue', 'req-default']);
});

test('a tenant token never widens to all spaces (403)', async () => {
  const { status, body } = await ask({ 'X-Oracle-Tenant': '*', 'X-Oracle-Tenant-Token': 'tok-blue' });
  expect(status).toBe(403);
  expect(body.entries).toBeUndefined();
});

test('no credential asking for all spaces is refused', async () => {
  const { status } = await ask({ 'X-Oracle-Tenant': '*' });
  expect(status).toBeGreaterThanOrEqual(401);
});
