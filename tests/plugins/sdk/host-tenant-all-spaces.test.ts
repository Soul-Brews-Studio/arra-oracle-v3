/** host.tenant inside an allowed all-spaces read (#3313): no clause, no current tenant. The default refusal answers 400. */
import { expect, test } from 'bun:test';
import { createTenantFetch } from '@/middleware/tenant.ts';
import * as members from '@/plugins/sdk/members.ts';

const allSpacesRequest = () => new Request('http://x/', { headers: { 'X-Oracle-Tenant': '*' } });

test('an allowed all-spaces read has no clause and no current tenant', async () => {
  const seen: unknown[] = [];
  const handler = createTenantFetch((() => {
    const tenant = members.createHostTenant();
    seen.push(tenant.where('d'), tenant.current());
    return new Response('ok');
  }) as never, () => null);
  expect((await handler(allSpacesRequest())).status).toBe(200);
  expect(seen).toEqual([{ clause: '', params: [] }, undefined]);
});

test('the default refusal answers 400 and never runs the handler', async () => {
  let ran = false;
  const handler = createTenantFetch((() => { ran = true; return new Response('ok'); }) as never);
  expect((await handler(allSpacesRequest())).status).toBe(400);
  expect(ran).toBe(false);
});
