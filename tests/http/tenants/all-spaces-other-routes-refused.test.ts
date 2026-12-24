// Only GET /api/search and GET /api/list answer across every space (#3299). Any other route refuses the marker with a
// 400 that says so, rather than reading one tenant while the caller believes it read all of them.
import { expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';

test('GET /api/reflect with X-Oracle-Tenant: * is 400, naming the routes that do answer', async () => {
  const { status, body } = await ask('/api/reflect', EVERYTHING);
  expect(status).toBe(400);
  expect(body.error).toContain('GET /api/search, GET /api/list, GET /api/doc/<id>, GET /api/traces[/<id>] and GET /api/audit only');
});

test('the marker beside another tenant header is a conflict, not a choice', async () => {
  const { status, body } = await ask('/api/list', { ...EVERYTHING, 'X-Tenant-ID': 'cedar' });
  expect(status).toBe(400);
  expect(body.error).toContain('conflicting tenant headers');
});
