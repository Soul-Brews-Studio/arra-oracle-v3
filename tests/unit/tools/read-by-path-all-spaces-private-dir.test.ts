// #3388: an all-spaces read by path of an unindexed file under a private space's ψ/tenants/<id>/ is refused, as it is for the default caller.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createTenantFetch } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, setup, teardown } from './_read-owner-kit.ts';

beforeEach(async () => {
  await setup();
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  fs.mkdirSync(path.join(ctx.repoRoot, 'ψ/tenants/relic'), { recursive: true });
  fs.writeFileSync(path.join(ctx.repoRoot, 'ψ/tenants/relic/s.md'), 'RELIC-SECRET');
});
afterEach(teardown);

test('all-spaces path read of a private tenants dir file is not found', async () => {
  const r = await createTenantFetch(
    async () => Response.json(await handleRead(ctx, { file: 'ψ/tenants/relic/s.md' })), () => null,
  )(new Request('http://local/x', { headers: { 'X-Oracle-Tenant': '*' } })).then((x) => x.json() as Promise<any>);
  expect(r.content[0].text).not.toContain('RELIC-SECRET');
});
