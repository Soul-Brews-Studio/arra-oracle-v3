// A project name holds no control character, also not first or last: every reader of a project judges the value as it
// arrived. Spaces around a name are not part of it: the trimmed name is what a reader returns.
import { expect, test } from 'bun:test';
import { explicitProject, isProjectName, namedProject, projectNameOrNull, storedProject } from '@/tools/project-name.ts';

const ENDS = ['a/b\n', '\na/b', 'a/b\r\n\t', '\ta/b', 'a/b\u0085', '\u0085a/b', 'a/b\u2028', '\u2029a/b', 'github.com/a/b\n', 'a/\u2028b'];

test.each(ENDS)('a control character at an end or inside (case %#) is not a project name for any reader', (value) => {
  expect(isProjectName(value)).toBe(false);
  expect(projectNameOrNull(value)).toBeNull();
  expect(storedProject(value).ok).toBe(false);
  expect(explicitProject(value).ok).toBe(false);
  expect(namedProject(value).ok).toBe(false);
});

test('spaces around a name are read off: the trimmed name is returned', () => {
  expect(projectNameOrNull('  github.com/a/b ')).toBe('github.com/a/b');
  expect(storedProject(' my-project ')).toEqual({ ok: true, project: 'my-project' });
  expect(storedProject(' Owner/Repo ')).toEqual({ ok: true, project: 'github.com/owner/repo' });
  expect(explicitProject(' Owner/Repo ')).toEqual({ ok: true, project: 'github.com/owner/repo' });
});
