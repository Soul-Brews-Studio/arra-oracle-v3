// #3388: a root made of links to same-named checkouts gives the ids, files and projects the checkouts themselves would give.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { linkRoot, restoreLinkEnv } from './kit.ts';
import { rowsOf } from './rows.ts';

beforeEach(() => { delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT; delete process.env.ORACLE_PRIVATE_SPACES; });
afterEach(restoreLinkEnv);

const LEVELS = ['github.com', 'github.com/acme', 'github.com/acme/a', 'github.com/acme/a/ψ'];

for (const level of LEVELS) {
  test(`a link at ${level}`, () => {
    const k = linkRoot('scope-linked-root-');
    for (const area of ['memory/learnings', 'memory/resonance', 'memory/retrospectives/2026-12/01', 'learn/zed/lib', 'inbox']) {
      k.put(`code/github.com/acme/a/ψ/${area}/note.md`, `## Note\nWords only the ${area} file holds, long enough to be stored as a section.\n`);
    }
    k.link(`root/${level}`, `code/${level}`);
    const rows = rowsOf(k.at('root'));
    expect(rows.length).toBe(5);
    expect(rows).toEqual(rowsOf(k.at('code')));
  });
}

test("a private space's checkout elsewhere is left out at every level", () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  for (const level of ['github.com', 'github.com/relic', 'github.com/relic/a', 'github.com/relic/a/ψ']) {
    const k = linkRoot('scope-linked-private-');
    k.put('code/github.com/relic/a/ψ/memory/learnings/note.md', '# Note\n\nA made-up note of the private space.\n');
    k.link(`root/${level}`, `code/${level}`);
    expect({ level, rows: rowsOf(k.at('root')) }).toEqual({ level, rows: [] });
  }
});
