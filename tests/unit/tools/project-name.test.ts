// What a project name is: plain segments separated by `/`. One table for every writer.
import { expect, test } from 'bun:test';
import { PROJECT_NAME_MAX, explicitProject, isProjectName, projectNameOrNull, storedProject } from '@/tools/project-name.ts';

const NAMES = ['owner/repo', 'github.com/owner/repo', 'my-project', 'gitlab.com/x/y', 'crew/x', 'https://github.com/owner/repo',
  'git@github.com:owner/repo.git', '..hidden', 'a..b', '.github', 'owner/...', 'Arra Oracle', 'owner/โปรเจกต์', 'r'.repeat(PROJECT_NAME_MAX)];
const NOT_NAMES = ['', '   ', '.', '..', '../..', 'a/./b', 'a/../b', 'owner/..', 'a//b', '/a/b', 'a/b/', 'a\\b', 'a\u0000b', 'a\nb', 'a\tb', 'a\u007fb',
  'https://', 'https://github.com//x', 'r'.repeat(PROJECT_NAME_MAX + 1), 7, null, undefined, {}];

test.each(NAMES)('%p is a project name', (value) => { expect(isProjectName(value)).toBe(true); });
test.each(NOT_NAMES)('case %# is not a project name', (value) => { expect(isProjectName(value)).toBe(false); });

test('a derived value is itself, trimmed, or nothing', () => {
  expect(projectNameOrNull('github.com/owner/repo')).toBe('github.com/owner/repo');
  expect(projectNameOrNull('/Users/n/Code/github.com/O/R')).toBe('/Users/n/Code/github.com/O/R');
  for (const value of ['github.com/../..', 'a\\b', '', '  ', null, undefined]) expect(projectNameOrNull(value)).toBeNull();
});

test('an HTTP value is stored as sent, trimmed and lowercased; a blank one is null; nothing given stays nothing', () => {
  expect(storedProject('GitHub.com/Owner/Repo')).toEqual({ ok: true, project: 'github.com/owner/repo' });
  expect(storedProject('Owner/Repo')).toEqual({ ok: true, project: 'owner/repo' });
  expect(storedProject('https://github.com/Owner/Repo/')).toEqual({ ok: true, project: 'https://github.com/owner/repo/' });
  expect(storedProject('github.com/Owner')).toEqual({ ok: true, project: 'github.com/owner' });
  expect(storedProject(undefined)).toEqual({ ok: true, project: undefined });
  expect(storedProject(null)).toEqual({ ok: true, project: null });
  for (const blank of ['', '   ']) expect(storedProject(blank)).toEqual({ ok: true, project: null });
  expect(storedProject('a/../b').ok).toBe(false);
});

test('an oracle_learn value: a known form is stored as github.com/owner/repo, an unknown plain form names none, the rest is an error', () => {
  expect(explicitProject('Owner/Repo')).toEqual({ ok: true, project: 'github.com/owner/repo' });
  expect(explicitProject('/Users/someone/Code/github.com/owner/repo/src')).toEqual({ ok: true, project: 'github.com/owner/repo' });
  for (const value of [undefined, null, '', 'my-project', 'gitlab.com/x/y', '/some/local/path/', '/']) expect(explicitProject(value)).toEqual({ ok: true, project: null });
  for (const value of ['../..', 'owner/..', 'a//b', 'a\\b', 'owner/re\u0000po', '/tmp/../x', 7, {}]) expect(explicitProject(value).ok).toBe(false);
});
