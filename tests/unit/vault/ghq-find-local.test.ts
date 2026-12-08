import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ghqFindLocal } from '@/vault/ghq.ts';

// The vault repo is looked up where ghq keeps it, <root>/<host>/<owner>/<repo>, instead of `ghq list -p <repo>`,
// which walked every repository under the root on each call: 2.4-6.6 s on the server thread (2026-12-07).
const root = mkdtempSync(join(tmpdir(), 'arra-ghq-'));
for (const p of ['github.com/o/vault', 'gitlab.com/o/vault', 'gitlab.com/x/only-gitlab', 'github.com/o/vault-2']) mkdirSync(join(root, p), { recursive: true });
afterAll(() => rmSync(root, { recursive: true, force: true }));

test('owner/repo, host/owner/repo and a bare repo name resolve to the checkout', () => {
  expect(ghqFindLocal('o/vault', [root])).toBe(join(root, 'github.com/o/vault'));
  expect(ghqFindLocal('gitlab.com/o/vault', [root])).toBe(join(root, 'gitlab.com/o/vault'));
  expect(ghqFindLocal('only-gitlab', [root])).toBe(join(root, 'gitlab.com/x/only-gitlab'));
});

test('github.com wins over other hosts, and names match exactly', () => {
  expect(ghqFindLocal('vault', [root])).toBe(join(root, 'github.com/o/vault'));
  expect(ghqFindLocal('o/vau', [root])).toBeNull();
});

test('a repo that is not there is null, at once', () => {
  const started = performance.now();
  expect(ghqFindLocal('no-such-vault-repo-2856', [root])).toBeNull();
  expect(ghqFindLocal('o/missing', [root, join(root, 'nope')])).toBeNull();
  expect(performance.now() - started).toBeLessThan(200);
});
