// Core's own jobs are the server's work, whoever's call starts them.
import { expect, test } from 'bun:test';
import { defineExtension } from '@/extensions/define.ts';
import { createExtensionRegistry } from '@/extensions/registry.ts';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';

test('a job started inside a space runs in none', () => {
  const ran: string[] = [];
  const job = { name: 'sweep', start: () => { ran.push(currentTenantId() ?? 'none'); }, stop: () => {} };
  const registry = createExtensionRegistry([defineExtension({ name: 'sweeper', what: 'x', jobs: () => [job] })], {}, { warn: () => {} });
  runWithTenant('cedar', () => registry.startJobs({} as never));
  registry.stopJobs();
  expect(ran).toEqual(['none']);
});
