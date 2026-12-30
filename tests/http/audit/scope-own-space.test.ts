// GET /api/audit shows the caller's own space, nothing of another (#3388). A row from before migration 0061 has no space and is not shown.
import { afterAll, expect, test } from 'bun:test';
import { ask, clear, ids } from './audit-kit.ts';

afterAll(clear);

test('a named space sees its own entries only', async () => {
  const { status, body } = await ask({ 'X-Oracle-Tenant': 'blue', 'X-Oracle-Tenant-Token': 'tok-blue' });
  expect(status).toBe(200);
  expect(ids(body)).toEqual(['req-blue']);
});

test('no header is the default space: its own entries, not blue, relic or the unspaced row', async () => {
  const { status, body } = await ask({ 'X-Oracle-Tenant-Token': 'tok-default' });
  expect(status).toBe(200);
  expect(ids(body)).toEqual(['req-default']);
});

test('a private space sees its own entries with its own token', async () => {
  const { body } = await ask({ 'X-Oracle-Tenant': 'relic', 'X-Oracle-Tenant-Token': 'tok-relic' });
  expect(ids(body)).toEqual(['req-relic']);
});
