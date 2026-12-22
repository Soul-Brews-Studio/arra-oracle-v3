// oracle_learn (vault mode): the project forms in use keep their folder and their stored value. Dots inside a name are
// part of the name; only a whole segment `.` or `..` is not.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { beside, learn, projectOf, vault } from './_learn-vault-kit.ts';

const KEPT: Array<[string, string | null]> = [
  ['owner/repo', 'github.com/owner/repo'],
  ['github.com/Owner/Repo', 'github.com/owner/repo'],
  ['https://github.com/Owner/Repo', 'github.com/owner/repo'],
  ['https://github.com/owner/repo.git', 'github.com/owner/repo'],
  ['/Users/someone/Code/github.com/owner/repo', 'github.com/owner/repo'],
  ['git@github.com:owner/repo.git', 'github.com/git@github.com:owner/repo.git'],
  ['owner/..hidden', 'github.com/owner/..hidden'],
  ['owner/a..b', 'github.com/owner/a..b'],
  ['owner/.github', 'github.com/owner/.github'],
  ['owner/โปรเจกต์', 'github.com/owner/โปรเจกต์'],
  ['my-project', null],
  ['gitlab.com/x/y', null],
  ['/some/local/path/', null],
  ['Arra Oracle', null],
];

test.each(KEPT)('project %p is stored as %p in its own folder', async (project, stored) => {
  const before = beside();
  const { isError, out } = await learn({ project });
  expect(isError).toBe(false);
  expect(path.dirname(out.file!)).toBe(path.join(vault, stored ?? '_universal', 'ψ', 'memory', 'learnings'));
  expect(projectOf(out.id!)).toBe(stored);
  expect(beside()).toEqual(before);
});

test('a project derived from `source` keeps its folder too', async () => {
  const { out } = await learn({ source: 'rrr: Owner/Repo' });
  expect(path.dirname(out.file!)).toBe(path.join(vault, 'github.com/owner/repo', 'ψ', 'memory', 'learnings'));
  expect(projectOf(out.id!)).toBe('github.com/owner/repo');
});
