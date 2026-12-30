// #3388: a private space's vault is walked by that space's own run only.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { getAllMarkdownFiles } from '@/indexer/walk-markdown.ts';
import { vaultScope } from '@/indexer/vault-scope.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { linkRoot, restoreLinkEnv } from './kit.ts';

beforeEach(() => { process.env.ORACLE_PRIVATE_SPACES = 'relic'; delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT; });
afterEach(restoreLinkEnv);

const OWN = 'github.com/relic/r/ψ/memory/learnings';
function vault() {
  const k = linkRoot('scope-private-');
  k.put(`${OWN}/kept.md`);
  k.put('github.com/acme/a/ψ/memory/learnings/mine.md');
  k.put('github.com/acme/a/ψ/tenants/relic/note.md');
  k.link('github.com/acme/a/ψ/memory/learnings/in', OWN);
  k.link('github.com/acme/a/ψ/memory/learnings/one.md', `${OWN}/kept.md`);
  k.link('github.com/acme/a/ψ/memory/resonance', OWN);
  return k;
}

for (const flag of [undefined, '1']) {
  test(`another space's run reads its own notes only (ORACLE_INDEX_FOLLOW_LINKS_OUT=${flag ?? 'unset'})`, () => {
    if (flag) process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT = flag;
    const k = vault();
    for (const space of [undefined, 'default', 'acme']) {
      const files = runWithTenant(space, () => getAllMarkdownFiles(k.root, vaultScope(k.root)));
      expect({ space, files: k.rel(files) }).toEqual({ space, files: ['github.com/acme/a/ψ/memory/learnings/mine.md'] });
      expect(runWithTenant(space, () => getAllMarkdownFiles(k.at('github.com/acme/a/ψ/memory/resonance')))).toEqual([]);
    }
  });
}

test('a run started at the private vault itself answers the same way', () => {
  const k = vault();
  expect(getAllMarkdownFiles(k.at(OWN))).toEqual([]);
});

test("the space's own run reads it, in any spelling of the id", () => {
  const k = vault();
  for (const space of ['relic', 'Relic']) {
    expect(k.rel(runWithTenant(space, () => getAllMarkdownFiles(k.at(OWN))))).toEqual([`${OWN}/kept.md`]);
  }
});

test("the vault's own name counts as well as its real place", () => {
  process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT = '1';
  const k = linkRoot('scope-private-name-');
  k.put('store/memory/learnings/kept.md');
  k.link('github.com/relic/p/ψ', 'store');
  const read = () => k.rel(getAllMarkdownFiles(k.at('github.com/relic/p/ψ/memory/learnings')));
  expect(read()).toEqual([]);
  expect(runWithTenant('relic', read)).toEqual(['github.com/relic/p/ψ/memory/learnings/kept.md']);
});
