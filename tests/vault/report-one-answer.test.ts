import { expect, test } from 'bun:test';
import { describeVault } from '../../src/vault/report.ts';

// #2856: a configured-but-broken vault must not read as plain "off".
const missing = () => { throw new Error('Vault repo "coverage-vault" not found via ghq. Run vault:init first.'); };

test('repo set, not enabled, unresolvable -> misconfigured, repo and error kept', () => {
  const r = describeVault({ repo: 'coverage-vault', enabled: false, resolve: missing });
  expect(r.state).toBe('misconfigured');
  expect(r.repo).toBe('coverage-vault');
  expect(r.source).toBe('settings.vault_repo');
  expect(r.path).toBeNull();
  expect(r.error).toContain('not found via ghq');
});

test('nothing configured -> unconfigured, no source', () => {
  const r = describeVault({ repo: null, enabled: false, resolve: missing });
  expect(r).toMatchObject({ state: 'unconfigured', repo: null, path: null, source: null });
});

test('resolvable: disabled vs ok carry the same path', () => {
  const resolve = () => '/ghq/github.com/o/vault';
  expect(describeVault({ repo: 'o/vault', enabled: false, resolve })).toMatchObject({ state: 'disabled', path: '/ghq/github.com/o/vault' });
  expect(describeVault({ repo: 'o/vault', enabled: true, resolve })).toMatchObject({ state: 'ok', path: '/ghq/github.com/o/vault' });
});
