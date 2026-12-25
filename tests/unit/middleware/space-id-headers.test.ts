// The tenant headers and a tenant API key give the canonical lowercased id (#3388).
import { afterEach, expect, test } from 'bun:test';
import { tenantIdFromHeaders } from '@/middleware/tenant.ts';

const saved = process.env.ORACLE_TENANT_API_KEYS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_API_KEYS; else process.env.ORACLE_TENANT_API_KEYS = saved; });

test('every header spelling names the one space', () => {
  expect(tenantIdFromHeaders(new Headers({ 'X-Oracle-Tenant': 'Blue' }))).toBe('blue');
  expect(tenantIdFromHeaders(new Headers({ 'X-Tenant-ID': 'BLUE' }))).toBe('blue');
  expect(tenantIdFromHeaders(new Headers({ 'X-Oracle-Tenant': 'Blue', 'X-Org-Id': 'blue' }))).toBe('blue');
});

test('two different spaces in the headers still conflict', () => {
  expect(() => tenantIdFromHeaders(new Headers({ 'X-Oracle-Tenant': 'Blue', 'X-Org-Id': 'cedar' }))).toThrow('conflicting tenant headers');
});

test('a tenant API key configured in another case pins the lowercased space', () => {
  process.env.ORACLE_TENANT_API_KEYS = 'Blue=blue-key';
  expect(tenantIdFromHeaders(new Headers({ 'X-API-Key': 'blue-key' }))).toBe('blue');
  expect(tenantIdFromHeaders(new Headers({ 'X-API-Key': 'blue-key', 'X-Oracle-Tenant': 'blue' }))).toBe('blue');
  expect(() => tenantIdFromHeaders(new Headers({ 'X-API-Key': 'blue-key', 'X-Oracle-Tenant': 'cedar' }))).toThrow('conflicting tenant credentials');
});
