/**
 * Studio tells "this space is not for this browser" from any other 400 by the server's sentence (frontend/shared-ui/src/space-refusal.ts).
 * Here the sentences come from the server's own code, in every way it can refuse the space a browser remembers. A sentence that changes here
 * and not there would give Studio back its pages of errors.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { defaultTenantRefusal } from '@/middleware/default-tenant.ts';
import { createTenantFetch } from '@/middleware/tenant.ts';
import { refusalReason } from '../../../frontend/shared-ui/src/space-refusal.ts';

const NAMES = ['ORACLE_PRIVATE_SPACES', 'ORACLE_TENANT_TOKENS'] as const;
const before = NAMES.map((name) => process.env[name]);
afterAll(() => NAMES.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i]; }));
beforeEach(() => { process.env.ORACLE_PRIVATE_SPACES = 'cedar'; process.env.ORACLE_TENANT_TOKENS = JSON.stringify({ cedar: 'made-up-token' }); });

const named = createTenantFetch((() => Response.json({ success: true })) as never);
/** As a browser asks: the mark of Studio's own fetch is on it. */
const ask = async (headers: Record<string, string>) => {
  const request = new Request('http://localhost:47778/api/stats', { headers: { 'X-Requested-With': 'arra-studio', ...headers } });
  const answer = defaultTenantRefusal(request) ?? await named(request);
  const body = await answer.json() as { error?: string };
  return [answer.status, refusalReason(body.error)];
};

test('a remembered private space: no token, a wrong one, the right one', async () => {
  expect(await ask({ 'X-Oracle-Tenant': 'cedar' })).toEqual([400, 'no-token']);
  expect(await ask({ 'X-Oracle-Tenant': 'cedar', 'X-Oracle-Tenant-Token': 'other' })).toEqual([400, 'wrong-token']);
  expect(await ask({ 'X-Oracle-Tenant': 'cedar', 'X-Oracle-Tenant-Token': 'made-up-token' })).toEqual([200, null]);
});

test('a space no token opens: none on the server, a name that is no space, a broken list of tokens', async () => {
  process.env.ORACLE_TENANT_TOKENS = '';
  expect(await ask({ 'X-Oracle-Tenant': 'cedar', 'X-Oracle-Tenant-Token': 'made-up-token' })).toEqual([400, 'closed']);
  expect(await ask({ 'X-Oracle-Tenant': 'not a space' })).toEqual([400, 'closed']);
  for (const broken of ['cedar', 'cedar=a,cedar=b']) { // no pair, and one space twice
    process.env.ORACLE_TENANT_TOKENS = broken;
    expect([broken, await ask({ 'X-Oracle-Tenant': 'cedar' })]).toEqual([broken, [400, 'closed']]);
  }
});

test('no space chosen: open, or the default space asks for its own token', async () => {
  expect(await ask({})).toEqual([200, null]);
  process.env.ORACLE_TENANT_TOKENS = JSON.stringify({ default: 'made-up-token' });
  expect(await ask({})).toEqual([400, 'no-token']);
  expect(await ask({ 'X-Oracle-Tenant-Token': 'other' })).toEqual([400, 'wrong-token']);
  expect(await ask({ 'X-Oracle-Tenant-Token': 'made-up-token' })).toEqual([200, null]);
});

test('a refusal that is about the request stays with the page that asked', async () => {
  expect(await ask({ 'X-Oracle-Tenant': '*' })).toEqual([400, null]); // Studio sends it only to the reads that answer it
  expect(await ask({ 'X-Oracle-Tenant': 'cedar', 'X-Tenant-Id': 'maple' })).toEqual([400, null]);
});
