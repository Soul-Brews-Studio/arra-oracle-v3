/** ownsProject: which project is a named space's own (#3388). The default space and no space own none by this rule. */
import { afterAll, expect, test } from 'bun:test';
import { ownsProject } from '@/indexer/own-projects.ts';

const saved = process.env.ORACLE_PRIVATE_SPACES;
process.env.ORACLE_PRIVATE_SPACES = 'secretroom';
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved; });

test('the project under the space\'s owner segment is its own, in any case', () => {
  expect(ownsProject('github.com/acme/one-oracle', 'acme')).toBe(true);
  expect(ownsProject('github.com/Acme/one-oracle', 'ACME')).toBe(true);
});

test('another owner\'s project, the shared root vault and an empty name are not', () => {
  expect(ownsProject('github.com/other/their-oracle', 'acme')).toBe(false);
  expect(ownsProject('(root)', 'acme')).toBe(false);
  expect(ownsProject('', 'acme')).toBe(false);
});

test('no space and the default space own nothing by this rule', () => {
  expect(ownsProject('github.com/acme/one-oracle', undefined)).toBe(false);
  expect(ownsProject('github.com/default/one-oracle', 'default')).toBe(false);
});

test('a space named like a host does not own every project under that host', () => {
  expect(ownsProject('github.com/acme/one-oracle', 'github.com')).toBe(false);
  expect(ownsProject('gitlab.com/acme/one-oracle', 'GitLab.com')).toBe(false);
});

test('a private space\'s vault belongs to that space only', () => {
  expect(ownsProject('github.com/secretroom/acme', 'acme')).toBe(false);
  expect(ownsProject('github.com/secretroom/acme', 'secretroom')).toBe(true);
});

test('a repo named like the space, under another owner, is not the space\'s own', () => {
  expect(ownsProject('github.com/acme/one-oracle', 'one-oracle')).toBe(false);
  expect(ownsProject('github.com/other/acme', 'acme')).toBe(false);
});
