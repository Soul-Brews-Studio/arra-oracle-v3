// #3313: MCP oracle_read with no tenant (a stdio client, or HTTP with no X-Oracle-Tenant) returned another tenant's
// note by id. No tenant = the default tenant only.
import { expect, test } from 'bun:test';
import { dbMod } from '@tests/_support/all-spaces-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';

const ctx = { db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: process.cwd(), vectorStatus: 'connected', version: 'test' } as never;

test('oracle_read with no tenant: another tenant\'s id is not found, the default tenant\'s id reads', async () => {
  const foreign = await runWithTenant(undefined, () => handleRead(ctx, { id: 'cedar-0' }));
  expect(foreign.isError).toBe(true);
  expect(foreign.content[0].text).not.toContain('note cedar-0');
  const own = await runWithTenant(undefined, () => handleRead(ctx, { id: 'self-0' }));
  expect(own.isError).toBeUndefined();
  expect(own.content[0].text).toContain('note self-0');
});
