import { createTenantFetch, TENANT_HEADER } from '@/middleware/tenant.ts';

/** Run it as a request that reads all spaces (`X-Oracle-Tenant: *`), through the real tenant layer. */
export async function inAllSpaces<T>(run: () => Promise<T>): Promise<T> {
  let answer!: T;
  await createTenantFetch(async () => { answer = await run(); return new Response(); }, () => null)(new Request('http://local/x', { headers: { [TENANT_HEADER]: '*' } }));
  return answer;
}
