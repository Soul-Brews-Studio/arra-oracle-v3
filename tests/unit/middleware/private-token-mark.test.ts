// The mark says "this call showed the private space's own token" (#3436). Only checking the token sets it.
import { afterAll, expect, test } from 'bun:test';
import { privateTokenAccepted, runAsOpenedPrivateSpace, withTokenMark } from '@/middleware/private-token-mark.ts';
import { createTenantFetch, runWithTenant } from '@/middleware/tenant.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const T = 'X-Oracle-Tenant', K = 'X-Oracle-Tenant-Token';
const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic,amber', ORACLE_TENANT_TOKENS: 'relic=relic-t,cedar=cedar-t,*=star-t', ORACLE_TENANT_API_KEYS: 'relic=relic-key' });
afterAll(undo);
const relic = () => privateTokenAccepted('relic');
const over = async (headers: Record<string, string>, ask = relic) => {
  let marked: boolean | string = 'not run';
  const res = await createTenantFetch(() => { marked = ask(); return new Response('ok'); }, () => null)(new Request('http://local/x', { headers }));
  return [res.status, marked];
};

test('HTTP: its own token sets it, in any case of the id', async () => {
  expect(await over({ [T]: 'relic', [K]: 'relic-t' })).toEqual([200, true]);
  expect(await over({ [T]: 'RELIC', [K]: 'relic-t' })).toEqual([200, true]);
  expect(await over({ 'X-API-Key': 'relic-key', [K]: 'relic-t' })).toEqual([200, true]);
});

test('HTTP: no token, a wrong one, the * token, another space\'s, or an API key alone: refused before anything runs', async () => {
  for (const token of [undefined, 'nope', 'star-t', 'cedar-t']) expect(await over({ [T]: 'relic', ...(token ? { [K]: token } : {}) })).toEqual([400, 'not run']);
  expect(await over({ 'X-API-Key': 'relic-key' })).toEqual([400, 'not run']);
  expect(await over({ [T]: 'amber', [K]: 'star-t' }, () => privateTokenAccepted('amber'))).toEqual([400, 'not run']);
});

test('HTTP: another space, no space or all spaces never has it, also with the token in the header', async () => {
  expect(await over({ [T]: 'cedar', [K]: 'cedar-t' })).toEqual([200, false]);
  expect(await over({ [T]: 'cedar', [K]: 'cedar-t' }, () => privateTokenAccepted('cedar'))).toEqual([200, false]); // not a private space
  expect(await over({ [K]: 'relic-t' })).toEqual([400, 'not run']); // the name was forgotten: not quietly the default space
  expect(await over({ [T]: '*', [K]: 'relic-t' })).toEqual([200, false]);
});

test('runWithTenant alone never sets it', () => {
  expect(relic()).toBe(false);
  expect(runWithTenant('relic', relic)).toBe(false);
});

test('it counts for the current space only, and an inner check replaces it', () => {
  const shown = new Headers({ [K]: 'relic-t' });
  expect(withTokenMark('relic', shown, relic)).toBe(false); // no space in context
  runAsOpenedPrivateSpace('relic', 'relic-t', () => {
    expect(relic()).toBe(true);
    expect(privateTokenAccepted('amber')).toBe(false);
    expect(runWithTenant('cedar', relic)).toBe(false);
    expect(runWithTenant('amber', () => privateTokenAccepted('amber'))).toBe(false);
    expect(runWithTenant(undefined, relic)).toBe(false);
    expect(withTokenMark('relic', new Headers(), relic)).toBe(false);
  });
  expect(relic()).toBe(false);
});

test('it follows the work into awaits and does not leak to work beside it', async () => {
  const inside = runAsOpenedPrivateSpace('relic', 'relic-t', async () => { await Bun.sleep(5); return relic(); });
  const beside = runWithTenant('relic', async () => { await Bun.sleep(1); return relic(); });
  expect(await Promise.all([inside, beside])).toEqual([true, false]);
});

test('runAsOpenedPrivateSpace: a wrong token or a space that is not private runs nothing, and the error has no token in it', () => {
  const run = (id: string, token: string) => { try { runAsOpenedPrivateSpace(id, token, () => { throw new Error('ran'); }); } catch (error) { return (error as Error).message; } };
  expect(run('relic', 'nope')).toBe('invalid tenant token');
  expect(run('relic', '')).toBe('tenant token required');
  expect(run('relic', 'made-up\nsecret')).toBe('invalid tenant token');
  expect(run('cedar', 'cedar-t')).toBe('not a private space');
  expect(run('amber', 'star-t')).toContain('no token configured');
});
