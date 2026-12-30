/** #3369: commit and issue links share one repo URL, so project 'owner/repo' never becomes https://owner/repo/issues/N. */
import { expect, test } from 'bun:test';
import { draw, trace } from './kit';
import { commitUrl, issueUrl, repoUrl } from '../docLink';
import { FoundItems } from '../FoundItems';

test('repoUrl: owner/repo, a host path, a full URL, nothing', () => {
  expect(repoUrl('acme/repo')).toBe('https://github.com/acme/repo');
  expect(repoUrl('github.com/acme/repo')).toBe('https://github.com/acme/repo');
  expect(repoUrl('gitlab.com/acme/repo/')).toBe('https://gitlab.com/acme/repo');
  expect(repoUrl('https://github.com/acme/repo.git')).toBe('https://github.com/acme/repo');
  expect(repoUrl(null)).toBeNull();
  expect(commitUrl('acme/repo', 'abc')).toBe('https://github.com/acme/repo/commit/abc');
  expect(issueUrl('acme/repo', 7)).toBe('https://github.com/acme/repo/issues/7');
});

test('an issue with no url links to the project issue on github.com', () => {
  const html = draw(<FoundItems trace={trace('t', { project: 'acme/repo', foundIssues: [{ number: 7, title: 'seven' }] })} />);
  expect(html).toContain('href="https://github.com/acme/repo/issues/7"');
  expect(html).not.toContain('https://acme/repo');
});
