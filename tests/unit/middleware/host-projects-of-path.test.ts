// #3388: the host/owner/repo a FILE path names, for judging the file's own project rather than a row's column.
import { expect, test } from 'bun:test';
import { hostProjectsOfPath, projectMatchesTenant } from '@/middleware/tenant-project.ts';

test('a ghq spelling names its project, with dots resolved and case folded', () => {
  expect(hostProjectsOfPath('github.com/Relic/vault/ψ/memory/n.md')).toEqual(['github.com/relic/vault']);
  expect(hostProjectsOfPath('github.com/nat/../relic//vault/./ψ/n.md')).toEqual(['github.com/relic/vault']);
  expect(hostProjectsOfPath('git.acme.io/relic/vault/n.md')).toEqual(['git.acme.io/relic/vault']);
});

test('an absolute spelling is found at its known host; a repo-relative path names none', () => {
  expect(hostProjectsOfPath('/home/u/ghq/github.com/relic/vault/n.md')).toEqual(['github.com/relic/vault']);
  expect(hostProjectsOfPath('ψ/memory/relic/n.md')).toEqual([]);
  expect(hostProjectsOfPath('github.com/relic')).toEqual([]);
});

test('documented limit: a dotted first segment is a host only with an owner and a repo after it', () => {
  expect(projectMatchesTenant('acme.io/repo/sub', 'acme.io')).toBe(false);
  expect(projectMatchesTenant('acme.io/repo/sub', 'repo')).toBe(true);
  expect(projectMatchesTenant('acme.io/x', 'acme.io')).toBe(true);
});
