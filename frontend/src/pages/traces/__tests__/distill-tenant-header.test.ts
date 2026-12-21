/**
 * #3369: under Everything the tenant wrapper sends nothing on a POST, so the server distilled in the default space
 * and answered 404 for a trace from another one. The page names the trace's own space on the request.
 */
import { afterEach, expect, test } from 'bun:test';
import { fakeServer, trace } from './kit';
import { distillTrace } from '../api';
import { distillAndReload } from '../detail';

let server: ReturnType<typeof fakeServer> | null = null;
afterEach(() => server?.restore());

test('distillTrace with a tenant sends X-Oracle-Tenant, and the JSON content type still', async () => {
  server = fakeServer({ 'POST /api/traces/t/distill': [200, {}] });
  await distillTrace('t', 'a', true, 'cedar');
  expect(server.asked[0].tenant).toBe('cedar');
  expect(server.asked[0].contentType).toBe('application/json');
  await distillTrace('t', 'a', true);
  expect(server.asked[1].tenant).toBeNull();
});

test('distillAndReload posts and re-reads in the trace tenant', async () => {
  server = fakeServer({ 'POST /api/traces/t/distill': [200, {}], 'GET /api/traces/t': [200, trace('t', { status: 'distilled' })] });
  const r = await distillAndReload(trace('t', { tenant: 'cedar' }), 'a', false);
  expect(server.asked.map((a) => a.tenant)).toEqual(['cedar', 'cedar']);
  expect(r.ok && r.data.tenant).toBe('cedar');   // kept, so a second action still names the space
});
