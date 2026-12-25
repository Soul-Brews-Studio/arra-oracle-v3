// A tenant id may contain ':', so the menu settings key must not be `tenant:<id>:<key>`: tenant "a" with key "b:c" and tenant
// "a:b" with key "c" shared one row (#3388). The key now carries the id as base64url, which has no ':'.
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { menuLegacySettingKey, menuSettingKey } from '@/menu/tenant.ts';

const keyFor = (tenant: string | undefined, key: string) => runWithTenant(tenant, () => menuSettingKey(key));

test('two (tenant, key) pairs that used to join to one string get two keys', () => {
  expect(keyFor('a', 'b:c')).not.toBe(keyFor('a:b', 'c'));
});

test('distinct tenants keep distinct keys, and the default tenant keeps the bare key', () => {
  const tenants = ['a', 'a:b', 'a:b:c', 'b'];
  expect(new Set(tenants.map((t) => keyFor(t, 'menu_gist_url'))).size).toBe(tenants.length);
  expect(keyFor(undefined, 'menu_gist_url')).toBe('menu_gist_url');
  expect(keyFor('default', 'menu_gist_url')).toBe('menu_gist_url');
});

test('another case of an id is the same space, so the same key (#3388)', () => {
  expect(keyFor('A', 'menu_gist_url')).toBe(keyFor('a', 'menu_gist_url'));
});

test('the old key is offered for a read only where it was unambiguous', () => {
  expect(runWithTenant('blue', () => menuLegacySettingKey('menu_gist_url'))).toBe('tenant:blue:menu_gist_url');
  expect(runWithTenant('a:b', () => menuLegacySettingKey('menu_gist_url'))).toBeUndefined();
  expect(runWithTenant(undefined, () => menuLegacySettingKey('menu_gist_url'))).toBeUndefined();
});
