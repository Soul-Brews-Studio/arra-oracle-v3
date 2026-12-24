/** Without an all-spaces allow, X-Oracle-Tenant: * answers 400 and never reaches the plugin (#3313). */
import { expect, test } from 'bun:test';
import { createTenantFetch } from '@/middleware/tenant.ts';

const allSpacesRequest = () => new Request('http://x/', { headers: { 'X-Oracle-Tenant': '*' } });

test('the default refusal answers 400 and never runs the handler', async () => {
  let ran = false;
  const handler = createTenantFetch((() => { ran = true; return new Response('ok'); }) as never);
  expect((await handler(allSpacesRequest())).status).toBe(400);
  expect(ran).toBe(false);
});
