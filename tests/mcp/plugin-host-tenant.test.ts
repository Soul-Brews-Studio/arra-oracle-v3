/** Over MCP the server strips `tenant` from the arguments and runs the tool inside that tenant: ctx.host.tenant is the caller's. */
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { callToolHandler, withProxyServer } from './support/server.ts';

const FIXTURES = join(import.meta.dir, '..', 'plugins', 'sdk', 'fixtures');

async function callAs(args: Record<string, unknown>) {
  const runtime = await loadUnifiedPlugins({ dirs: [FIXTURES], warn: () => {} });
  const server = withProxyServer({ unifiedRuntime: runtime });
  try {
    const response = await callToolHandler(server)({ params: { name: 'host_probe_tenant', arguments: args } });
    return JSON.parse(response.content[0].text);
  } finally { await server.cleanup(); }
}

test('a plugin tool sees the MCP caller\'s tenant through host.tenant, and the stripped argument stays stripped', async () => {
  const body = await callAs({ tenant_id: 'tenant-b', keep: true });
  expect(body).toEqual({ id: 'tenant-b', where: { clause: 'AND d.tenant_id = ?', params: ['tenant-b'] }, args: [{ keep: true }] });
});

test('no tenant argument: the default tenant, narrowed by its clause', async () => {
  const body = await callAs({});
  expect(body).toMatchObject({ id: 'default', where: { clause: 'AND d.tenant_id = ?', params: ['default'] } });
});
