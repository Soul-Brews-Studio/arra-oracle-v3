// #3313: menuVisibleWhere had no tenant clause when the request named no tenant, so GET /api/menu/items listed every
// tenant's items. No tenant header reads the default tenant's items only.
import { afterAll, expect, test } from 'bun:test';
import { like } from 'drizzle-orm';
import { db, menuItems } from '@/db/index.ts';
import { createTenantFetch, TENANT_HEADER } from '@/middleware/tenant.ts';
import { createRoutes as createMenuRoutes } from '@/routes/menu/routes.gen.ts';

const app = createMenuRoutes();
const handle = createTenantFetch((request) => app.handle(request));
const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const saved = process.env.ORACLE_TENANT_TOKENS;

afterAll(() => {
  db.delete(menuItems).where(like(menuItems.path, `%${stamp}%`)).run();
  if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved;
});

async function post(slug: string, headers: Record<string, string>) {
  const res = await handle(new Request('http://local/api/menu/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ path: `/${slug}`, label: slug, groupKey: 'tools' }),
  }));
  expect(res.status).toBe(201);
}

test('no tenant header: GET /api/menu/items lists no other tenant\'s item', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token';
  await post(`self-${stamp}`, {});
  await post(`cedar-${stamp}`, { [TENANT_HEADER]: 'cedar', 'X-Oracle-Tenant-Token': 'cedar-token' });
  const res = await handle(new Request('http://local/api/menu/items'));
  const body = await res.json() as unknown;
  const paths = JSON.stringify(body);
  expect(res.status).toBe(200);
  expect(paths).toContain(`/self-${stamp}`);
  expect(paths).not.toContain(`/cedar-${stamp}`);
});
