// #3388: a project's ψ is read where it is that project's own: its directory under the root, or its place in a vault repo there.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { vaultScope } from '@/indexer/vault-scope.ts';
import { linkRoot, restoreLinkEnv } from './kit.ts';

beforeEach(() => { delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT; delete process.env.ORACLE_PRIVATE_SPACES; });
afterEach(restoreLinkEnv);

const NOTE = 'memory/learnings/a.md';
const world = () => {
  const k = linkRoot('scope-place-');
  k.put(`root/github.com/acme/real/ψ/${NOTE}`);
  k.put(`root/github.com/acme/store/github.com/acme/kept/ψ/${NOTE}`);
  k.put(`root/plain/ψ/${NOTE}`);
  k.put(`away/github.com/acme/far/ψ/${NOTE}`);
  k.link('root/github.com/acme/kept/ψ', 'root/github.com/acme/store/github.com/acme/kept/ψ');
  k.link('root/github.com/acme/alias/ψ', 'root/github.com/acme/real/ψ');
  k.link('root/github.com/acme/dir', 'root/plain');
  k.link('root/github.com/acme/far/ψ', 'away/github.com/acme/far/ψ');
  const scope = vaultScope(k.at('root'));
  return { k, reads: (project: string) => scope.reads(k.at(`root/github.com/acme/${project}/ψ/${NOTE}`)), scope };
};

test('its own directory, and its place in a vault repo under the root', () => {
  const { reads, scope } = world();
  expect([reads('real'), reads('kept')]).toEqual([true, true]);
  expect(scope.skipped.size).toBe(0);
});

test('not another place', () => {
  const { reads, scope } = world();
  expect([reads('alias'), reads('dir'), reads('far')]).toEqual([false, false, false]);
  expect(scope.skipped.size).toBe(3);
});

test('a path that does not exist, or is not under the root, is not read', () => {
  const { k, reads, scope } = world();
  expect(reads('missing')).toBe(false);
  expect(scope.reads(k.at(`away/github.com/acme/far/ψ/${NOTE}`))).toBe(false);
});
