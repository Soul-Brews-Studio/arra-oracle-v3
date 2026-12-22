// What a project name is: plain segments separated by `/`. One table for every writer.
import { expect, test } from 'bun:test';
import { PROJECT_NAME_MAX, explicitProject, isProjectName, projectNameOrNull, storedProject } from '@/tools/project-name.ts';

const NAMES = ['owner/repo', 'github.com/owner/repo', 'my-project', 'gitlab.com/x/y', 'crew/x', 'https://github.com/owner/repo',
  'git@github.com:owner/repo.git', '..hidden', 'a..b', '.github', 'owner/...', 'Arra Oracle', 'owner/โปรเจกต์', 'r'.repeat(PROJECT_NAME_MAX)];
const NOT_NAMES = ['', '   ', '.', '..', '../..', 'a/./b', 'a/../b', 'owner/..', 'a//b', '/a/b', 'a/b/', 'a\\b', 'a\u0000b', 'a\nb', 'a\tb', 'a\u007fb',
  'https://', 'https://github.com//x', 'r'.repeat(PROJECT_NAME_MAX + 1), 7, null, undefined, {}];

test.each(NAMES)('%p is a project name', (value) => { expect(isProjectName(value)).toBe(true); });
test.each(NOT_NAMES)('case %# is not a project name', (value) => { expect(isProjectName(value)).toBe(false); });

test('a derived value is itself or nothing', () => {
  expect(projectNameOrNull('github.com/owner/repo')).toBe('github.com/owner/repo');
  for (const value of ['github.com/../..', 'a\\b', '', null, undefined]) expect(projectNameOrNull(value)).toBeNull();
});

test('a stored value is lowercased; nothing given stays nothing; anything else is an error', () => {
  expect(storedProject('GitHub.com/Owner/Repo')).toEqual({ ok: true, project: 'github.com/owner/repo' });
  expect(storedProject(undefined)).toEqual({ ok: true, project: undefined });
  expect(storedProject(null)).toEqual({ ok: true, project: null });
  expect(storedProject('')).toEqual({ ok: true, project: '' });
  expect(storedProject('a/../b').ok).toBe(false);
});

test('a named project: a known form is normalised, an unknown plain form names none, the rest is an error', () => {
  expect(explicitProject('Owner/Repo')).toEqual({ ok: true, project: 'github.com/owner/repo' });
  expect(explicitProject('/Users/someone/Code/github.com/owner/repo/src')).toEqual({ ok: true, project: 'github.com/owner/repo' });
  for (const value of [undefined, null, '', 'my-project', 'gitlab.com/x/y', '/some/local/path/', '/']) expect(explicitProject(value)).toEqual({ ok: true, project: null });
  for (const value of ['../..', 'owner/..', 'a//b', 'a\\b', 'owner/re\u0000po', '/tmp/../x', 7, {}]) expect(explicitProject(value).ok).toBe(false);
});
