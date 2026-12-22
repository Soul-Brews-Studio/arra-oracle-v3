// namedProject is the one reading of a `project` a caller named: oracle_learn (explicitProject) and the HTTP writers
// (storedProject) both go through it, so a form is taken by both or by neither. Normalised first, judged after.
import { expect, test } from 'bun:test';
import { explicitProject, namedProject, storedProject } from '@/tools/project-name.ts';

const FORMS = ['owner/repo', 'github.com/Owner/Repo', 'https://github.com/Owner/Repo/', '/Users/n/Code/github.com/O/R', '/Users/n/Code/github.com/O/R/', '/home/n/ghq/github.com/O/R',
  'my-project', 'gitlab.com/x/y', '/some/local/path/', '/owner/repo', 'owner/repo/', '../..', 'a//b', 'a\\b', '/tmp/../x', 'https://github.com/../up', 'owner/repo\n', `owner/${'r'.repeat(300)}`];

test.each(FORMS)('form %p: both readers agree on taken or refused, and on the normalised value', (form) => {
  const named = namedProject(form);
  const tool = explicitProject(form);
  const http = storedProject(form);
  expect(tool.ok).toBe(named.ok);
  expect(http.ok).toBe(named.ok);
  if (named.ok && tool.ok && http.ok) {
    expect(tool.project).toBe(named.project);
    expect(http.project).toBe(named.project ?? named.plain);
  }
});

test('a local path and a URL with a trailing slash are the repo they name', () => {
  for (const form of ['/Users/n/Code/github.com/O/R', '/Users/n/Code/github.com/O/R/', 'https://github.com/O/R/']) {
    expect(namedProject(form)).toEqual({ ok: true, project: 'github.com/o/r', plain: null });
  }
  expect(namedProject('/some/Local/path/')).toEqual({ ok: true, project: null, plain: 'some/local/path' });
});
