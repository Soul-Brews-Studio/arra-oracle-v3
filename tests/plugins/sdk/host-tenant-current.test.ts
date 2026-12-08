/** host.tenant.current() (#3153): "no tenant" as undefined, which id() cannot say (it falls back to `default`). */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let members: typeof import('@/plugins/sdk/members.ts');
beforeAll(async () => { env = await openSdkTestDb(); members = await import('@/plugins/sdk/members.ts'); });
afterAll(() => env.close());

describe('host.tenant.current', () => {
  test('undefined with no tenant while id() is "default"; the tenant inside one; the two never disagree about a real tenant', async () => {
    const { runWithTenant, currentTenantId } = await import('@/middleware/tenant.ts');
    const tenant = members.createHostTenant();
    expect(tenant.current()).toBeUndefined();
    expect(tenant.id()).toBe('default');
    expect(runWithTenant('acme', () => [tenant.current(), tenant.id()])).toEqual(['acme', 'acme']);
    expect(runWithTenant(undefined, () => tenant.current())).toBeUndefined();
    expect(runWithTenant('acme', () => tenant.current() === currentTenantId())).toBe(true);
  });
});
