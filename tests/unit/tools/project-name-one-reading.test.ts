// namedProject is the one decision on a `project` a caller named: oracle_learn (explicitProject) and the HTTP writers
// (storedProject) both ask it, so a form is taken by both or by neither. What each stores for a form it takes is its own.
import { expect, test } from 'bun:test';
import { explicitProject, namedProject, storedProject } from '@/tools/project-name.ts';

const TAKEN = ['owner/repo', 'github.com/Owner/Repo', 'https://github.com/Owner/Repo/', '/Users/n/Code/github.com/O/R', '/Users/n/Code/github.com/O/R/', '/home/n/ghq/github.com/O/R',
  'my-project', 'gitlab.com/x/y', '/some/local/path/', '/owner/repo', 'owner/repo/', 'github.com/owner', 'git@github.com:o/r.git', '', '  ', '/'];
const REFUSED = ['../..', 'a//b', 'a\\b', '/tmp/../x', 'https://github.com/../up', 'owner/repo\n', '\n', `owner/${'r'.repeat(300)}`,
  '../../github.com/o/r', 'x//github.com/o/r', `/${'d'.repeat(300)}/github.com/o/r`];

test.each(TAKEN)('form %p is taken by both writers', (form) => {
  expect(namedProject(form).ok).toBe(true);
  expect(explicitProject(form).ok).toBe(true);
  expect(storedProject(form).ok).toBe(true);
});

test.each(REFUSED)('form %p is refused by both writers', (form) => {
  expect(namedProject(form).ok).toBe(false);
  expect(explicitProject(form).ok).toBe(false);
  expect(storedProject(form).ok).toBe(false);
});

test('a local path and a URL with a trailing slash: the tool stores the repo they name, HTTP stores the value as sent', () => {
  for (const form of ['/Users/n/Code/github.com/O/R', '/Users/n/Code/github.com/O/R/', 'https://github.com/O/R/']) {
    expect(explicitProject(form)).toEqual({ ok: true, project: 'github.com/o/r' });
    expect(storedProject(form)).toEqual({ ok: true, project: form.toLowerCase() });
  }
});
