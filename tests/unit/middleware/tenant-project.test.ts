// #3388: one rule for "does this project belong to this tenant": the whole project or its owner segment, never a host.
import { expect, test } from 'bun:test';
import { projectMatchesTenant } from '@/middleware/tenant-project.ts';
import { projectMatchesTenant as filesCopy } from '@/routes/files/tenant.ts';
import { projectMatchesTenant as migrateCopy } from '@/vault/migrate.ts';

test('the owner segment and the whole project match', () => {
  expect(projectMatchesTenant('github.com/acme/oracle', 'acme')).toBe(true);
  expect(projectMatchesTenant('Acme/oracle', 'acme')).toBe(true);
  expect(projectMatchesTenant('acme', 'ACME')).toBe(true);
});

test('a repo-name segment or a host is not an owner', () => {
  expect(projectMatchesTenant('github.com/other/acme', 'acme')).toBe(false);
  expect(projectMatchesTenant('github.com/other/oracle', 'github.com')).toBe(false);
  expect(projectMatchesTenant('github.com', 'github.com')).toBe(false);
});

test('a path with dots, NUL or an absolute root never matches', () => {
  expect(projectMatchesTenant('github.com/acme/../x', 'acme')).toBe(false);
  expect(projectMatchesTenant('/acme/oracle', 'acme')).toBe(false);
  expect(projectMatchesTenant('acme\0/oracle', 'acme')).toBe(false);
});

test('files and vault migrate use the same helper', () => {
  expect(filesCopy).toBe(projectMatchesTenant);
  expect(migrateCopy).toBe(projectMatchesTenant);
});

test('a dotted space id is not a host: it matches its own owner segment', () => {
  expect(projectMatchesTenant('github.com/acme.io/x', 'acme.io')).toBe(true);
  expect(projectMatchesTenant('acme.io/x', 'acme.io')).toBe(true);
  expect(projectMatchesTenant('github.com/other/x', 'acme.io')).toBe(false);
  expect(projectMatchesTenant('github.com/other/x', 'gitlab.com')).toBe(false);
});
