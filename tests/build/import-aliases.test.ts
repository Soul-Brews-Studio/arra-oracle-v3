/**
 * Deep relative imports stay gone (CLAUDE.md "Path aliases"). Every import that crosses into src/, tools/ or tests/
 * from another top-level folder, or climbs two or more levels, uses @/, @tools/ or @tests/. The codemod that made
 * them so (scripts/codemod-aliases.ts) is the rule: if it would rewrite anything, this fails and names the file.
 * Fix: `bun scripts/codemod-aliases.ts --write`.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, aliasFor, rewrite, trackedFiles } from '../../scripts/codemod-aliases.ts';

describe('import aliases', () => {
  test('no deep relative import is left for the codemod to rewrite', () => {
    const left = trackedFiles().filter((file) => rewrite(file, readFileSync(resolve(ROOT, file), 'utf8')).count > 0);
    expect(left).toEqual([]);
  });

  test('the rule: cross-tree or two levels up becomes an alias; near imports stay relative', () => {
    expect(aliasFor('tests/http/x.test.ts', '../../src/server.ts')).toBe('@/server.ts');
    expect(aliasFor('src/routes/a/b.ts', '../../catalog/catalog.ts')).toBe('@/catalog/catalog.ts');
    expect(aliasFor('scripts/x.ts', '../tools/export-app/index.ts')).toBe('@tools/export-app/index.ts');
    expect(aliasFor('src/routes/a/b.ts', '../route.ts')).toBeNull();
    expect(aliasFor('src/routes/a/b.ts', './c.ts')).toBeNull();
    expect(aliasFor('scripts/x.ts', '../package.json')).toBeNull();
  });

  test('a rewrite touches module specifiers only', () => {
    const text = "import a from '../../src/a.ts';\nconst u = new URL('../../src/a.ts', import.meta.url);\n";
    const { text: out, count } = rewrite('tests/x/y.test.ts', text);
    expect(count).toBe(1);
    expect(out).toContain("from '@/a.ts'");
    expect(out).toContain("new URL('../../src/a.ts'");
  });
});
